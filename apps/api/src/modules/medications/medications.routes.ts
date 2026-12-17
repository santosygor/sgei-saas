import { Router } from "express";
import { PERMISSIONS, importMedicationsToStockSchema } from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requireAnyPermission, requirePermission } from "../../middleware/auth";
import { syncAnvisaCmedFromUrl } from "../../services/anvisa-cmed.service";
import { asyncHandler, getPagination, validateBody } from "../../utils/http";

export const medicationsRouter = Router();

medicationsRouter.use(authenticate());

medicationsRouter.get(
  "/catalog",
  requireAnyPermission(PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

    const where = q
      ? {
          OR: [
            { ean1: { equals: q } },
            { ean2: { equals: q } },
            { ean3: { equals: q } },
            { registroAnvisa: { equals: q } },
            { ggremCode: { equals: q } },
            { productName: { contains: q, mode: "insensitive" as const } },
            { substance: { contains: q, mode: "insensitive" as const } },
            { laboratory: { contains: q, mode: "insensitive" as const } },
            { ean1: { contains: q } },
          ],
        }
      : {};

    const [items, total, totalInCatalog, lastSync] = await Promise.all([
      prisma.medicationCatalog.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ productName: "asc" }, { presentation: "asc" }],
      }),
      prisma.medicationCatalog.count({ where }),
      prisma.medicationCatalog.count(),
      prisma.medicationSyncLog.findFirst({ orderBy: { syncedAt: "desc" } }),
    ]);

    res.json({
      medications: items.map((m) => ({
        ...m,
        pf18: m.pf18 !== null ? Number(m.pf18) : null,
        pmc18: m.pmc18 !== null ? Number(m.pmc18) : null,
      })),
      pagination: { page, limit, total },
      meta: {
        totalInCatalog,
        lastSync,
      },
    });
  })
);

medicationsRouter.post(
  "/sync",
  requirePermission(PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const result = await syncAnvisaCmedFromUrl(req.auth!.userId);
    res.json({
      message: `Base oficial ANVISA/CMED sincronizada com ${result.totalRows.toLocaleString("pt-BR")} apresentações.`,
      ...result,
    });
  })
);

medicationsRouter.post(
  "/import-to-stock",
  requirePermission(PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(importMedicationsToStockSchema, req.body);
    const companyId = req.auth!.companyId;

    const meds = await prisma.medicationCatalog.findMany({
      where: { id: { in: data.medicationIds } },
    });

    const summary = await prisma.$transaction(async (tx) => {
      const categories = await tx.category.findMany({ where: { companyId } });
      const catMap = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c.id]));

      const existingProducts = await tx.product.findMany({
        where: { companyId },
        select: { sku: true, barcode: true },
      });
      const existingSkus = new Set(existingProducts.map((p) => p.sku.toLowerCase()));
      const existingBarcodes = new Set(
        existingProducts.filter((p) => p.barcode).map((p) => p.barcode!.toLowerCase())
      );

      let imported = 0;
      let skipped = 0;

      for (const med of meds) {
        const sku = `ANVISA-${med.ggremCode}`.slice(0, 50);
        const barcode = med.ean1 ?? med.ean2 ?? med.ean3 ?? null;

        if (
          existingSkus.has(sku.toLowerCase()) ||
          (barcode && existingBarcodes.has(barcode.toLowerCase()))
        ) {
          skipped += 1;
          continue;
        }

        let categoryId: string | null = null;
        if (med.therapeuticClass) {
          const catName = med.therapeuticClass.slice(0, 80).trim();
          const catKey = catName.toLowerCase();
          if (catMap.has(catKey)) {
            categoryId = catMap.get(catKey)!;
          } else {
            const createdCat = await tx.category.create({
              data: { companyId, name: catName },
            });
            categoryId = createdCat.id;
            catMap.set(catKey, createdCat.id);
          }
        }

        const fullName = med.presentation
          ? `${med.productName} — ${med.presentation}`.slice(0, 160)
          : med.productName.slice(0, 160);

        await tx.product.create({
          data: {
            companyId,
            categoryId,
            sku,
            barcode,
            name: fullName,
            description: `${med.substance} | ${med.laboratory} | Reg. ANVISA: ${med.registroAnvisa}`.slice(
              0,
              500
            ),
            mainUnit: data.mainUnit,
            minStock: data.minStock,
            currentStock: 0,
            costPrice: med.pf18 !== null ? Number(med.pf18) : 0,
            requiresBatch: true,
            requiresExpiry: true,
            attributes: {
              source: "ANVISA_CMED",
              substance: med.substance,
              laboratory: med.laboratory,
              registroAnvisa: med.registroAnvisa,
              ggremCode: med.ggremCode,
              productType: med.productType,
              tarja: med.tarja,
              pmc18: med.pmc18 !== null ? Number(med.pmc18) : null,
              hospitalRestriction: med.hospitalRestriction,
            },
          },
        });

        existingSkus.add(sku.toLowerCase());
        if (barcode) existingBarcodes.add(barcode.toLowerCase());
        imported += 1;
      }

      return { imported, skipped };
    });

    res.status(201).json({ summary });
  })
);
