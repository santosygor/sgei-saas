import { Router } from "express";
import {
  PERMISSIONS,
  createBatchMovementsSchema,
  createMovementSchema,
  previewFefoSchema,
} from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requirePermission } from "../../middleware/auth";
import { asyncHandler, getPagination, validateBody } from "../../utils/http";
import {
  createBatchStockMovements,
  createStockMovement,
  previewFefoAllocation,
} from "./movements.service";

export const movementsRouter = Router();

movementsRouter.use(authenticate());

movementsRouter.get(
  "/",
  requirePermission(PERMISSIONS.STOCK_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const { page, limit, skip } = getPagination(req.query);
    const productId = typeof req.query.productId === "string" ? req.query.productId : undefined;
    const type = typeof req.query.type === "string" ? req.query.type : undefined;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;

    const where = {
      companyId,
      ...(productId ? { productId } : {}),
      ...(type ? { type: type as never } : {}),
      ...(status ? { status: status as never } : {}),
    };

    const [movements, total] = await Promise.all([
      prisma.stockMovement.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          product: { select: { id: true, sku: true, name: true, mainUnit: true } },
          supplier: { select: { id: true, name: true } },
          batch: { select: { id: true, batchNumber: true, expiryDate: true } },
          allocations: {
            include: { batch: { select: { id: true, batchNumber: true, expiryDate: true } } },
          },
          requestedBy: { select: { id: true, name: true } },
          confirmedBy: { select: { id: true, name: true } },
          approvalRequest: true,
        },
      }),
      prisma.stockMovement.count({ where }),
    ]);

    res.json({
      movements: movements.map((m) => ({
        ...m,
        originalQuantity: Number(m.originalQuantity),
        conversionFactorUsed: Number(m.conversionFactorUsed),
        quantityMain: Number(m.quantityMain),
        unitCost: m.unitCost ? Number(m.unitCost) : null,
        allocations: m.allocations.map((a) => ({
          ...a,
          quantityMain: Number(a.quantityMain),
        })),
      })),
      pagination: { page, limit, total },
    });
  })
);

movementsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const data = validateBody(createMovementSchema, req.body);
    const result = await createStockMovement(req.auth!, data);
    res.status(201).json(result);
  })
);

movementsRouter.post(
  "/batch",
  asyncHandler(async (req, res) => {
    const data = validateBody(createBatchMovementsSchema, req.body);
    const result = await createBatchStockMovements(req.auth!, data.items);
    res.status(201).json(result);
  })
);

movementsRouter.post(
  "/preview-fefo",
  requirePermission(PERMISSIONS.STOCK_VIEW),
  asyncHandler(async (req, res) => {
    const data = validateBody(previewFefoSchema, req.body);
    const preview = await previewFefoAllocation(req.auth!, data);
    res.json({ preview });
  })
);
