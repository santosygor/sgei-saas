import { Router } from "express";
import {
  PERMISSIONS,
  computeReplenishmentSuggestion,
  createProductSchema,
  roundQty,
  unitConversionSchema,
  updateProductSchema,
} from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requireAnyPermission, requirePermission } from "../../middleware/auth";
import { AppError, assertFound } from "../../utils/errors";
import { asyncHandler, getPagination, getParam, validateBody } from "../../utils/http";

export const productsRouter = Router();

productsRouter.use(authenticate());

productsRouter.get(
  "/",
  requireAnyPermission(PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.STOCK_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const { page, limit, skip } = getPagination(req.query);
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const includeInactive = req.query.includeInactive === "true";
    const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;

    const where = {
      companyId,
      ...(includeInactive ? {} : { isActive: true }),
      ...(categoryId ? { categoryId } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { sku: { contains: search, mode: "insensitive" as const } },
              { barcode: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: "asc" },
        include: {
          category: { select: { id: true, name: true } },
          unitConversions: { where: { isActive: true }, orderBy: { unitCode: "asc" } },
        },
      }),
      prisma.product.count({ where }),
    ]);

    res.json({
      products: products.map((p) => ({
        ...p,
        minStock: Number(p.minStock),
        currentStock: Number(p.currentStock),
        costPrice: Number(p.costPrice),
        unitConversions: p.unitConversions.map((u) => ({
          ...u,
          factorToMain: Number(u.factorToMain),
        })),
      })),
      pagination: { page, limit, total },
    });
  })
);

productsRouter.get(
  "/lookup",
  requireAnyPermission(PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.STOCK_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q) {
      return res.json({ products: [] });
    }

    const products = await prisma.product.findMany({
      where: {
        companyId,
        isActive: true,
        OR: [
          { barcode: { equals: q, mode: "insensitive" } },
          { sku: { equals: q, mode: "insensitive" } },
          { name: { contains: q, mode: "insensitive" } },
          { sku: { contains: q, mode: "insensitive" } },
          { barcode: { contains: q, mode: "insensitive" } },
        ],
      },
      take: 12,
      orderBy: { name: "asc" },
      include: {
        category: { select: { id: true, name: true } },
        unitConversions: { where: { isActive: true }, orderBy: { unitCode: "asc" } },
      },
    });

    // Prioriza match exato de código de barras ou SKU no topo (ergonomia de leitor)
    const lowerQ = q.toLowerCase();
    products.sort((a, b) => {
      const aExact = a.barcode?.toLowerCase() === lowerQ || a.sku.toLowerCase() === lowerQ ? 0 : 1;
      const bExact = b.barcode?.toLowerCase() === lowerQ || b.sku.toLowerCase() === lowerQ ? 0 : 1;
      return aExact - bExact;
    });

    res.json({
      products: products.map((p) => ({
        ...p,
        minStock: Number(p.minStock),
        currentStock: Number(p.currentStock),
        costPrice: Number(p.costPrice),
        unitConversions: p.unitConversions.map((u) => ({
          ...u,
          factorToMain: Number(u.factorToMain),
        })),
      })),
    });
  })
);

productsRouter.get(
  "/replenishment",
  requireAnyPermission(PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.STOCK_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const targetDays = Math.min(90, Math.max(7, Number(req.query.targetDays ?? 30) || 30));
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000);

    const [products, outboundTotals, lastInbounds] = await Promise.all([
      prisma.product.findMany({
        where: { companyId, isActive: true },
        orderBy: { name: "asc" },
        include: { category: { select: { name: true } } },
      }),
      prisma.stockMovement.groupBy({
        by: ["productId"],
        where: {
          companyId,
          type: "OUTBOUND",
          status: "CONFIRMED",
          confirmedAt: { gte: thirtyDaysAgo },
        },
        _sum: { quantityMain: true },
      }),
      prisma.stockMovement.findMany({
        where: {
          companyId,
          type: "INBOUND",
          status: "CONFIRMED",
          supplierId: { not: null },
        },
        orderBy: { confirmedAt: "desc" },
        distinct: ["productId"],
        select: {
          productId: true,
          supplier: { select: { id: true, name: true } },
        },
      }),
    ]);

    const outboundMap = new Map(
      outboundTotals.map((o) => [o.productId, Number(o._sum.quantityMain ?? 0)])
    );
    const supplierMap = new Map(lastInbounds.map((i) => [i.productId, i.supplier]));

    const items = products.map((p) => {
      const currentStock = Number(p.currentStock);
      const minStock = Number(p.minStock);
      const costPrice = Number(p.costPrice);
      const totalOutbound30d = outboundMap.get(p.id) ?? 0;
      const calc = computeReplenishmentSuggestion({
        currentStock,
        minStock,
        totalOutbound30d,
        targetCoverageDays: targetDays,
      });

      return {
        productId: p.id,
        sku: p.sku,
        barcode: p.barcode,
        name: p.name,
        categoryName: p.category?.name ?? null,
        mainUnit: p.mainUnit,
        currentStock,
        minStock,
        costPrice,
        totalOutbound30d,
        lastSupplier: supplierMap.get(p.id) ?? null,
        estimatedOrderCost: roundQty(calc.suggestedOrderQty * costPrice, 2),
        ...calc,
      };
    });

    const priorityOrder = { OUT_OF_STOCK: 0, CRITICAL: 1, LOW: 2, OK: 3 };
    items.sort((a, b) => priorityOrder[a.riskLevel] - priorityOrder[b.riskLevel]);

    res.json({ items, targetDays });
  })
);

productsRouter.get(
  "/:id",
  requireAnyPermission(PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.STOCK_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const product = await prisma.product.findFirst({
      where: { id: getParam(req.params.id), companyId },
      include: {
        category: true,
        unitConversions: { where: { isActive: true } },
        batches: {
          where: { quantity: { gt: 0 } },
          orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        },
      },
    });
    assertFound(product, "Produto não encontrado");

    res.json({
      product: {
        ...product,
        minStock: Number(product.minStock),
        currentStock: Number(product.currentStock),
        costPrice: Number(product.costPrice),
        unitConversions: product.unitConversions.map((u) => ({
          ...u,
          factorToMain: Number(u.factorToMain),
        })),
        batches: product.batches.map((b) => ({
          ...b,
          quantity: Number(b.quantity),
        })),
      },
    });
  })
);

productsRouter.post(
  "/",
  requirePermission(PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(createProductSchema, req.body);
    const companyId = req.auth!.companyId;

    if (data.categoryId) {
      const cat = await prisma.category.findFirst({
        where: { id: data.categoryId, companyId },
      });
      assertFound(cat, "Categoria não encontrada nesta empresa");
    }

    const cleanBarcode = data.barcode?.trim() || null;
    if (cleanBarcode) {
      const dupBarcode = await prisma.product.findFirst({
        where: { companyId, barcode: cleanBarcode },
      });
      if (dupBarcode) {
        throw new AppError(
          `Código de barras ${cleanBarcode} já vinculado ao produto ${dupBarcode.name}`,
          409,
          "BARCODE_EXISTS"
        );
      }
    }

    // Se exige validade, recomenda-se lote; caso requiresExpiry seja true, habilita requiresBatch para rastreabilidade
    const requiresBatch = data.requiresExpiry ? true : data.requiresBatch;

    const product = await prisma.product.create({
      data: {
        companyId,
        categoryId: data.categoryId ?? null,
        sku: data.sku.trim(),
        barcode: cleanBarcode,
        name: data.name.trim(),
        description: data.description ?? null,
        mainUnit: data.mainUnit,
        minStock: data.minStock,
        costPrice: data.costPrice,
        requiresBatch,
        requiresExpiry: data.requiresExpiry,
      },
      include: { category: true, unitConversions: true },
    });

    res.status(201).json({
      product: {
        ...product,
        minStock: Number(product.minStock),
        currentStock: Number(product.currentStock),
        costPrice: Number(product.costPrice),
      },
    });
  })
);

productsRouter.put(
  "/:id",
  requirePermission(PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(updateProductSchema, req.body);
    const companyId = req.auth!.companyId;
    const id = getParam(req.params.id);

    const existing = await prisma.product.findFirst({ where: { id, companyId } });
    assertFound(existing, "Produto não encontrado");

    if (data.categoryId) {
      const cat = await prisma.category.findFirst({
        where: { id: data.categoryId, companyId },
      });
      assertFound(cat, "Categoria não encontrada nesta empresa");
    }

    const nextBarcode =
      data.barcode !== undefined ? data.barcode?.trim() || null : existing.barcode;
    if (nextBarcode && nextBarcode !== existing.barcode) {
      const dupBarcode = await prisma.product.findFirst({
        where: { companyId, barcode: nextBarcode, id: { not: id } },
      });
      if (dupBarcode) {
        throw new AppError(
          `Código de barras ${nextBarcode} já vinculado ao produto ${dupBarcode.name}`,
          409,
          "BARCODE_EXISTS"
        );
      }
    }

    const nextRequiresExpiry = data.requiresExpiry ?? existing.requiresExpiry;
    const nextRequiresBatch = nextRequiresExpiry ? true : (data.requiresBatch ?? existing.requiresBatch);

    const product = await prisma.product.update({
      where: { id },
      data: {
        sku: data.sku ?? existing.sku,
        barcode: nextBarcode,
        name: data.name ?? existing.name,
        description: data.description !== undefined ? data.description : existing.description,
        categoryId: data.categoryId !== undefined ? data.categoryId : existing.categoryId,
        mainUnit: data.mainUnit ?? existing.mainUnit,
        minStock: data.minStock ?? existing.minStock,
        costPrice: data.costPrice ?? existing.costPrice,
        requiresBatch: nextRequiresBatch,
        requiresExpiry: nextRequiresExpiry,
        isActive: data.isActive ?? existing.isActive,
        archivedAt:
          data.isActive === false ? new Date() : data.isActive === true ? null : existing.archivedAt,
      },
      include: { category: true, unitConversions: true },
    });

    res.json({
      product: {
        ...product,
        minStock: Number(product.minStock),
        currentStock: Number(product.currentStock),
        costPrice: Number(product.costPrice),
      },
    });
  })
);

productsRouter.post(
  "/:id/units",
  requirePermission(PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(unitConversionSchema, req.body);
    const companyId = req.auth!.companyId;
    const productId = getParam(req.params.id);

    const product = await prisma.product.findFirst({ where: { id: productId, companyId } });
    assertFound(product, "Produto não encontrado");

    if (data.unitCode === product.mainUnit) {
      throw new AppError(
        "A unidade alternativa não pode ter o mesmo código da unidade principal",
        400,
        "DUPLICATE_MAIN_UNIT"
      );
    }

    const conversion = await prisma.productUnitConversion.upsert({
      where: {
        productId_unitCode: {
          productId,
          unitCode: data.unitCode,
        },
      },
      update: {
        unitName: data.unitName,
        factorToMain: data.factorToMain,
        isActive: true,
      },
      create: {
        companyId,
        productId,
        unitCode: data.unitCode,
        unitName: data.unitName,
        factorToMain: data.factorToMain,
      },
    });

    res.status(201).json({
      conversion: {
        ...conversion,
        factorToMain: Number(conversion.factorToMain),
      },
    });
  })
);

productsRouter.delete(
  "/:id/units/:unitId",
  requirePermission(PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const productId = getParam(req.params.id);
    const unitId = getParam(req.params.unitId);

    const existing = await prisma.productUnitConversion.findFirst({
      where: { id: unitId, productId, companyId },
    });
    assertFound(existing, "Unidade de conversão não encontrada");

    await prisma.productUnitConversion.update({
      where: { id: unitId },
      data: { isActive: false },
    });

    res.json({ message: "Unidade alternativa removida" });
  })
);
