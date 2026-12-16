import { Router } from "express";
import { PERMISSIONS, supplierSchema } from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requirePermission } from "../../middleware/auth";
import { assertFound } from "../../utils/errors";
import { asyncHandler, getParam, validateBody } from "../../utils/http";

export const suppliersRouter = Router();

suppliersRouter.use(authenticate());

suppliersRouter.get(
  "/",
  requirePermission(PERMISSIONS.SUPPLIERS_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const includeInactive = req.query.includeInactive === "true";

    const suppliers = await prisma.supplier.findMany({
      where: {
        companyId,
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: { name: "asc" },
    });
    res.json({ suppliers });
  })
);

suppliersRouter.post(
  "/",
  requirePermission(PERMISSIONS.SUPPLIERS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(supplierSchema, req.body);
    const companyId = req.auth!.companyId;

    const supplier = await prisma.supplier.create({
      data: {
        companyId,
        name: data.name,
        document: data.document ?? null,
        email: data.email || null,
        phone: data.phone ?? null,
        address: data.address ?? null,
      },
    });

    res.status(201).json({ supplier });
  })
);

suppliersRouter.put(
  "/:id",
  requirePermission(PERMISSIONS.SUPPLIERS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(supplierSchema, req.body);
    const companyId = req.auth!.companyId;
    const id = getParam(req.params.id);

    const existing = await prisma.supplier.findFirst({ where: { id, companyId } });
    assertFound(existing, "Fornecedor não encontrado");

    const supplier = await prisma.supplier.update({
      where: { id },
      data: {
        name: data.name,
        document: data.document ?? null,
        email: data.email || null,
        phone: data.phone ?? null,
        address: data.address ?? null,
      },
    });

    res.json({ supplier });
  })
);

suppliersRouter.post(
  "/:id/archive",
  requirePermission(PERMISSIONS.SUPPLIERS_MANAGE),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const id = getParam(req.params.id);

    const existing = await prisma.supplier.findFirst({ where: { id, companyId } });
    assertFound(existing, "Fornecedor não encontrado");

    const supplier = await prisma.supplier.update({
      where: { id },
      data: {
        isActive: !existing.isActive,
        archivedAt: existing.isActive ? new Date() : null,
      },
    });

    res.json({ supplier });
  })
);
