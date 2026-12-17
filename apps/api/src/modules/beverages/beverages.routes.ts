import { Router } from "express";
import { PERMISSIONS, importBeveragesToStockSchema } from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requireAnyPermission, requirePermission } from "../../middleware/auth";
import {
  lookupBeverageByEan,
  searchAndCacheOpenFoodFacts,
  syncAmbevStarterPortfolio,
} from "../../services/open-food-facts.service";
import { asyncHandler, getPagination, validateBody } from "../../utils/http";

export const beveragesRouter = Router();

beveragesRouter.use(authenticate());

beveragesRouter.get(
  "/catalog",
  requireAnyPermission(PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req.query);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

    // Se digitou/bipou um EAN que ainda não está em cache, consulta ao vivo no Open Food Facts
    if (q && /^\d{8,14}$/.test(q)) {
      await lookupBeverageByEan(q);
    }

    const where = q
      ? {
          OR: [
            { barcode: { equals: q } },
            { barcode: { contains: q } },
            { productName: { contains: q, mode: "insensitive" as const } },
            { brand: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {};

    const [beverages, total, totalInCatalog] = await Promise.all([
      prisma.beverageCatalog.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ brand: "asc" }, { productName: "asc" }],
      }),
      prisma.beverageCatalog.count({ where }),
      prisma.beverageCatalog.count(),
    ]);

    res.json({
      beverages,
      pagination: { page, limit, total },
      meta: { totalInCatalog },
    });
  })
);

beveragesRouter.post(
  "/sync",
  requirePermission(PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    if (query) {
      const saved = await searchAndCacheOpenFoodFacts(query, 20);
      const totalInCatalog = await prisma.beverageCatalog.count();
      return res.json({
        message: `${saved} item(ns) sincronizado(s) do Open Food Facts para "${query}".`,
        totalSaved: saved,
        totalInCatalog,
      });
    }

    const result = await syncAmbevStarterPortfolio();
    res.json({
      message: `Portfólio inicial de bebidas/Ambev sincronizado (${result.totalInCatalog} itens indexados).`,
      ...result,
    });
  })
);

beveragesRouter.post(
  "/import-to-stock",
  requirePermission(PERMISSIONS.PRODUCTS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(importBeveragesToStockSchema, req.body);
    const companyId = req.auth!.companyId;

    const items = await prisma.beverageCatalog.findMany({
      where: { id: { in: data.beverageIds } },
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

      for (const bev of items) {
        const sku = `BEB-${bev.barcode}`.slice(0, 50);
        if (
          existingSkus.has(sku.toLowerCase()) ||
          existingBarcodes.has(bev.barcode.toLowerCase())
        ) {
          skipped += 1;
          continue;
        }

        let categoryId: string | null = null;
        const catName = (bev.category || "Bebidas").slice(0, 80).trim();
        const catKey = catName.toLowerCase();
        if (catMap.has(catKey)) {
          categoryId = catMap.get(catKey)!;
        } else {
          const createdCat = await tx.category.create({ data: { companyId, name: catName } });
          categoryId = createdCat.id;
          catMap.set(catKey, createdCat.id);
        }

        const fullName = [bev.productName, bev.quantityText].filter(Boolean).join(" ").slice(0, 160);

        await tx.product.create({
          data: {
            companyId,
            categoryId,
            sku,
            barcode: bev.barcode,
            name: fullName,
            description: [bev.brand, bev.quantityText].filter(Boolean).join(" • ") || null,
            mainUnit: data.mainUnit,
            minStock: data.minStock,
            currentStock: 0,
            costPrice: 0,
            requiresBatch: true,
            requiresExpiry: true,
            attributes: {
              source: bev.source,
              brand: bev.brand,
              quantityText: bev.quantityText,
            },
          },
        });

        existingSkus.add(sku.toLowerCase());
        existingBarcodes.add(bev.barcode.toLowerCase());
        imported += 1;
      }

      return { imported, skipped };
    });

    res.status(201).json({ summary });
  })
);
