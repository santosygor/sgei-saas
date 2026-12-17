import { Router } from "express";
import {
  PERMISSIONS,
  computeReplenishmentSuggestion,
  createProductSchema,
  importProductsSchema,
  isBatchExpired,
  roundQty,
  unitConversionSchema,
  updateProductSchema,
} from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requireAnyPermission, requirePermission } from "../../middleware/auth";
import { AppError, assertFound } from "../../utils/errors";
import { asyncHandler, getPagination, getParam, validateBody } from "../../utils/http";
import { lookupBeverageByEan } from "../../services/open-food-facts.service";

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

    const includeCatalog =
      req.query.includeCatalog === "true" || req.query.includeAnvisa === "true";
    const segment = req.auth!.companySegment;

    const anvisaMatches =
      includeCatalog && segment === "PHARMACY"
        ? await prisma.medicationCatalog.findMany({
            where: {
              OR: [
                { ean1: { equals: q } },
                { ean2: { equals: q } },
                { ean3: { equals: q } },
                { productName: { contains: q, mode: "insensitive" } },
                { substance: { contains: q, mode: "insensitive" } },
              ],
            },
            take: 5,
            orderBy: { productName: "asc" },
          })
        : [];

    let beverageMatches: any[] = [];
    if (includeCatalog && segment === "BEVERAGE_LOGISTICS") {
      if (/^\d{8,14}$/.test(q)) {
        await lookupBeverageByEan(q);
      }
      beverageMatches = await prisma.beverageCatalog.findMany({
        where: {
          OR: [
            { barcode: { equals: q } },
            { productName: { contains: q, mode: "insensitive" } },
            { brand: { contains: q, mode: "insensitive" } },
          ],
        },
        take: 5,
        orderBy: { productName: "asc" },
      });
    }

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
      anvisaMatches: anvisaMatches.map((m) => ({
        ...m,
        pf18: m.pf18 !== null ? Number(m.pf18) : null,
        pmc18: m.pmc18 !== null ? Number(m.pmc18) : null,
      })),
      beverageMatches,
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
  "/import",
  requirePermission(PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(importProductsSchema, req.body);
    const auth = req.auth!;
    const companyId = auth.companyId;

    const hasInitialStock = data.items.some((item) => item.initialStock > 0);
    if (hasInitialStock && !auth.permissions.includes(PERMISSIONS.STOCK_INBOUND)) {
      throw new AppError(
        "Permissão stock.inbound necessária para importar produtos com saldo inicial",
        403,
        "FORBIDDEN",
        { required: PERMISSIONS.STOCK_INBOUND }
      );
    }

    // Valida duplicidade interna na própria planilha antes de abrir transação
    const seenSkus = new Set<string>();
    const seenBarcodes = new Set<string>();
    for (const item of data.items) {
      const skuKey = item.sku.trim().toLowerCase();
      if (seenSkus.has(skuKey)) {
        throw new AppError(`SKU duplicado na planilha: ${item.sku}`, 400, "DUPLICATE_SKU_IN_CSV");
      }
      seenSkus.add(skuKey);

      const cleanBarcode = item.barcode?.trim() || null;
      if (cleanBarcode) {
        const bKey = cleanBarcode.toLowerCase();
        if (seenBarcodes.has(bKey)) {
          throw new AppError(
            `Código de barras duplicado na planilha: ${cleanBarcode}`,
            400,
            "DUPLICATE_BARCODE_IN_CSV"
          );
        }
        seenBarcodes.add(bKey);
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const existingCategories = await tx.category.findMany({ where: { companyId } });
      const categoryMap = new Map(
        existingCategories.map((c) => [c.name.trim().toLowerCase(), c.id])
      );

      const existingProducts = await tx.product.findMany({ where: { companyId } });
      const skuMap = new Map(existingProducts.map((p) => [p.sku.trim().toLowerCase(), p]));
      const barcodeMap = new Map(
        existingProducts
          .filter((p) => p.barcode)
          .map((p) => [p.barcode!.trim().toLowerCase(), p])
      );

      let created = 0;
      let updated = 0;
      let skipped = 0;
      let movementsCreated = 0;
      const now = new Date();

      for (const item of data.items) {
        const skuTrimmed = item.sku.trim();
        const skuKey = skuTrimmed.toLowerCase();
        const cleanBarcode = item.barcode?.trim() || null;
        const requiresExpiry = item.requiresExpiry;
        const requiresBatch = requiresExpiry ? true : item.requiresBatch;

        let parsedExpiry: Date | null = null;
        if (item.expiryDate) {
          parsedExpiry = new Date(item.expiryDate);
          if (Number.isNaN(parsedExpiry.getTime())) {
            throw new AppError(
              `Data de validade inválida para o SKU ${skuTrimmed}`,
              400,
              "INVALID_EXPIRY_DATE"
            );
          }
        }

        if (item.initialStock > 0 && requiresBatch && !item.batchNumber?.trim()) {
          throw new AppError(
            `SKU ${skuTrimmed} exige lote para registrar saldo inicial`,
            400,
            "BATCH_REQUIRED"
          );
        }
        if (item.initialStock > 0 && requiresExpiry && !parsedExpiry) {
          throw new AppError(
            `SKU ${skuTrimmed} exige data de validade para registrar saldo inicial`,
            400,
            "EXPIRY_REQUIRED"
          );
        }

        let categoryId: string | null = null;
        if (item.category?.trim()) {
          const catName = item.category.trim();
          const catKey = catName.toLowerCase();
          if (categoryMap.has(catKey)) {
            categoryId = categoryMap.get(catKey)!;
          } else {
            const createdCat = await tx.category.create({
              data: { companyId, name: catName },
            });
            categoryId = createdCat.id;
            categoryMap.set(catKey, createdCat.id);
          }
        }

        const existing = skuMap.get(skuKey);
        if (existing) {
          if (data.onConflict === "SKIP") {
            skipped += 1;
            continue;
          }

          if (cleanBarcode) {
            const ownerOfBarcode = barcodeMap.get(cleanBarcode.toLowerCase());
            if (ownerOfBarcode && ownerOfBarcode.id !== existing.id) {
              throw new AppError(
                `EAN ${cleanBarcode} já pertence ao produto ${ownerOfBarcode.sku}`,
                409,
                "BARCODE_EXISTS"
              );
            }
          }

          await tx.product.update({
            where: { id: existing.id },
            data: {
              name: item.name.trim(),
              barcode: cleanBarcode,
              categoryId: categoryId ?? existing.categoryId,
              mainUnit: item.mainUnit,
              minStock: item.minStock,
              costPrice: item.costPrice,
              requiresBatch,
              requiresExpiry,
              isActive: true,
              archivedAt: null,
            },
          });
          updated += 1;
          continue;
        }

        if (cleanBarcode && barcodeMap.has(cleanBarcode.toLowerCase())) {
          const owner = barcodeMap.get(cleanBarcode.toLowerCase())!;
          throw new AppError(
            `EAN ${cleanBarcode} já pertence ao produto ${owner.sku}`,
            409,
            "BARCODE_EXISTS"
          );
        }

        const initialQty = roundQty(item.initialStock, 4);
        const createdProduct = await tx.product.create({
          data: {
            companyId,
            categoryId,
            sku: skuTrimmed,
            barcode: cleanBarcode,
            name: item.name.trim(),
            mainUnit: item.mainUnit,
            minStock: item.minStock,
            currentStock: initialQty,
            costPrice: item.costPrice,
            requiresBatch,
            requiresExpiry,
          },
        });

        skuMap.set(skuKey, createdProduct);
        if (cleanBarcode) {
          barcodeMap.set(cleanBarcode.toLowerCase(), createdProduct);
        }

        if (initialQty > 0) {
          let batchId: string | null = null;
          if (requiresBatch && item.batchNumber?.trim()) {
            const createdBatch = await tx.batch.create({
              data: {
                companyId,
                productId: createdProduct.id,
                batchNumber: item.batchNumber.trim(),
                expiryDate: parsedExpiry,
                quantity: initialQty,
                status: isBatchExpired(parsedExpiry, now) ? "EXPIRED" : "ACTIVE",
              },
            });
            batchId = createdBatch.id;
          }

          const mov = await tx.stockMovement.create({
            data: {
              companyId,
              productId: createdProduct.id,
              batchId,
              type: "INBOUND",
              status: "CONFIRMED",
              originalUnit: item.mainUnit,
              originalQuantity: initialQty,
              conversionFactorUsed: 1,
              quantityMain: initialQty,
              unitCost: item.costPrice,
              reason: "Saldo inicial via importação CSV",
              requestedById: auth.userId,
              confirmedById: auth.userId,
              confirmedAt: now,
            },
          });

          if (batchId) {
            await tx.stockMovementAllocation.create({
              data: {
                movementId: mov.id,
                batchId,
                quantityMain: initialQty,
                expiryDateSnapshot: parsedExpiry,
              },
            });
          }

          movementsCreated += 1;
        }

        created += 1;
      }

      return { created, updated, skipped, movementsCreated };
    });

    res.status(201).json({ summary: result });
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
