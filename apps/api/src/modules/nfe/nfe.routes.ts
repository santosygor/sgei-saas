import { Router } from "express";
import { Prisma } from "@prisma/client";
import {
  PERMISSIONS,
  commitNfeImportSchema,
  parseNfeXml,
  previewNfeXmlSchema,
  roundQty,
} from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requirePermission } from "../../middleware/auth";
import { lookupBeverageByEan } from "../../services/open-food-facts.service";
import { createMovementInTransaction } from "../movements/movements.service";
import { AppError, assertFound } from "../../utils/errors";
import { asyncHandler, validateBody } from "../../utils/http";

export const nfeRouter = Router();

nfeRouter.use(authenticate());

function digitsOnly(val: string | null | undefined): string {
  return (val ?? "").replace(/\D/g, "");
}

nfeRouter.post(
  "/preview",
  requirePermission(PERMISSIONS.STOCK_INBOUND),
  asyncHandler(async (req, res) => {
    const data = validateBody(previewNfeXmlSchema, req.body);
    const auth = req.auth!;
    const companyId = auth.companyId;

    let parsed;
    try {
      parsed = parseNfeXml(data.xmlContent);
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : "Falha ao interpretar XML da NF-e",
        400,
        "INVALID_NFE_XML"
      );
    }

    const accessKey = parsed.invoice.accessKey;
    const alreadyImported = accessKey
      ? Boolean(
          await prisma.stockMovement.findFirst({
            where: {
              companyId,
              externalRef: accessKey,
              status: { not: "REJECTED" },
            },
            select: { id: true },
          })
        )
      : false;

    const suppliers = await prisma.supplier.findMany({
      where: { companyId, isActive: true },
    });
    const supplierDigits = digitsOnly(parsed.supplier.document);
    const matchedSupplier =
      (supplierDigits
        ? suppliers.find((s) => digitsOnly(s.document) === supplierDigits)
        : null) ??
      suppliers.find(
        (s) => s.name.trim().toLowerCase() === parsed.supplier.name.trim().toLowerCase()
      ) ??
      null;

    const products = await prisma.product.findMany({
      where: { companyId, isActive: true },
      include: { unitConversions: { where: { isActive: true } } },
    });

    const enrichedItems = [];
    for (const item of parsed.items) {
      const matchedProduct =
        (item.ean
          ? products.find((p) => p.barcode && p.barcode.trim() === item.ean)
          : null) ??
        products.find((p) => p.sku.trim().toLowerCase() === item.supplierCode.toLowerCase()) ??
        null;

      let catalogSuggestion: any = null;
      if (!matchedProduct && item.ean) {
        if (auth.companySegment === "PHARMACY") {
          const med = await prisma.medicationCatalog.findFirst({
            where: {
              OR: [{ ean1: item.ean }, { ean2: item.ean }, { ean3: item.ean }],
            },
          });
          if (med) {
            catalogSuggestion = {
              source: "ANVISA_CMED",
              name: `${med.productName} — ${med.presentation}`.slice(0, 160),
              category: med.therapeuticClass?.slice(0, 80) ?? "Medicamentos",
              attributes: {
                source: "ANVISA_CMED",
                substance: med.substance,
                laboratory: med.laboratory,
                registroAnvisa: med.registroAnvisa,
                ggremCode: med.ggremCode,
                tarja: med.tarja,
              },
            };
          }
        } else if (auth.companySegment === "BEVERAGE_LOGISTICS") {
          const bev = await lookupBeverageByEan(item.ean);
          if (bev) {
            catalogSuggestion = {
              source: "OPEN_FOOD_FACTS",
              name: [bev.productName, bev.quantityText].filter(Boolean).join(" ").slice(0, 160),
              category: bev.category ?? "Bebidas",
              attributes: {
                source: "OPEN_FOOD_FACTS",
                brand: bev.brand,
                quantityText: bev.quantityText,
              },
            };
          }
        }
      }

      const existingConversion = matchedProduct
        ? matchedProduct.unitConversions.find((u) => u.unitCode === item.unit)
        : null;

      const defaultMainUnit = matchedProduct
        ? matchedProduct.mainUnit
        : item.unit === "CX" || item.unit === "FD"
          ? "UN"
          : item.unit;

      enrichedItems.push({
        ...item,
        matchedProduct: matchedProduct
          ? {
              id: matchedProduct.id,
              sku: matchedProduct.sku,
              barcode: matchedProduct.barcode,
              name: matchedProduct.name,
              mainUnit: matchedProduct.mainUnit,
              requiresBatch: matchedProduct.requiresBatch,
              requiresExpiry: matchedProduct.requiresExpiry,
            }
          : null,
        catalogSuggestion,
        suggestedAction: matchedProduct ? "LINK_EXISTING" : "CREATE_NEW",
        suggestedMainUnit: defaultMainUnit,
        suggestedConversionFactor: existingConversion
          ? Number(existingConversion.factorToMain)
          : 1,
        requiresBatchDefault:
          matchedProduct?.requiresBatch ??
          (item.batches.length > 0 ||
            auth.companySegment === "PHARMACY" ||
            auth.companySegment === "BEVERAGE_LOGISTICS"),
        requiresExpiryDefault:
          matchedProduct?.requiresExpiry ??
          (item.batches.some((b) => Boolean(b.expiryDate)) ||
            auth.companySegment === "PHARMACY" ||
            auth.companySegment === "BEVERAGE_LOGISTICS"),
      });
    }

    res.json({
      invoice: parsed.invoice,
      alreadyImported,
      supplier: {
        ...parsed.supplier,
        matchedSupplierId: matchedSupplier?.id ?? null,
        matchedSupplierName: matchedSupplier?.name ?? null,
      },
      items: enrichedItems,
    });
  })
);

nfeRouter.post(
  "/import",
  requirePermission(PERMISSIONS.STOCK_INBOUND),
  asyncHandler(async (req, res) => {
    const data = validateBody(commitNfeImportSchema, req.body);
    const auth = req.auth!;
    const companyId = auth.companyId;

    const activeItems = data.items.filter((i) => i.action !== "SKIP");
    if (activeItems.length === 0) {
      throw new AppError("Selecione ao menos 1 item para dar entrada", 400, "NO_ACTIVE_ITEMS");
    }

    const hasCreateNew = activeItems.some((i) => i.action === "CREATE_NEW");
    if (hasCreateNew && !auth.permissions.includes(PERMISSIONS.PRODUCTS_MANAGE)) {
      throw new AppError(
        "Permissão products.manage necessária para cadastrar novos produtos da NF-e",
        403,
        "FORBIDDEN",
        { required: PERMISSIONS.PRODUCTS_MANAGE }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      if (data.accessKey) {
        const dup = await tx.stockMovement.findFirst({
          where: {
            companyId,
            externalRef: data.accessKey,
            status: { not: "REJECTED" },
          },
          select: { id: true },
        });
        if (dup) {
          throw new AppError(
            `Esta NF-e (chave ${data.accessKey}) já foi importada anteriormente`,
            409,
            "NFE_ALREADY_IMPORTED"
          );
        }
      }

      // 1. Resolve ou cadastra Fornecedor
      let supplierId = data.supplier.existingSupplierId ?? null;
      if (supplierId) {
        const sup = await tx.supplier.findFirst({ where: { id: supplierId, companyId } });
        assertFound(sup, "Fornecedor informado não encontrado");
      } else {
        const supDigits = digitsOnly(data.supplier.document);
        const existingSuppliers = await tx.supplier.findMany({ where: { companyId } });
        const byDoc = supDigits
          ? existingSuppliers.find((s) => digitsOnly(s.document) === supDigits)
          : null;

        if (byDoc) {
          supplierId = byDoc.id;
        } else {
          const createdSup = await tx.supplier.create({
            data: {
              companyId,
              name: data.supplier.name.trim(),
              document: data.supplier.document ?? null,
              email: data.supplier.email || null,
              phone: data.supplier.phone ?? null,
              address: data.supplier.address ?? null,
            },
          });
          supplierId = createdSup.id;
        }
      }

      const categories = await tx.category.findMany({ where: { companyId } });
      const catMap = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c.id]));

      let productsCreated = 0;
      let movementsCreated = 0;
      let alertsTriggered = 0;

      for (const item of activeItems) {
        let productId = item.productId ?? null;
        let productMainUnit = item.xmlUnit;

        if (item.action === "CREATE_NEW") {
          if (!item.newProduct) {
            throw new AppError("Dados do novo produto ausentes", 400, "NEW_PRODUCT_REQUIRED");
          }

          let categoryId: string | null = null;
          if (item.newProduct.category?.trim()) {
            const cName = item.newProduct.category.trim().slice(0, 80);
            const cKey = cName.toLowerCase();
            if (catMap.has(cKey)) {
              categoryId = catMap.get(cKey)!;
            } else {
              const createdCat = await tx.category.create({ data: { companyId, name: cName } });
              categoryId = createdCat.id;
              catMap.set(cKey, createdCat.id);
            }
          }

          const requiresExpiry = item.newProduct.requiresExpiry;
          const requiresBatch = requiresExpiry ? true : item.newProduct.requiresBatch;

          const createdProd = await tx.product.create({
            data: {
              companyId,
              categoryId,
              sku: item.newProduct.sku.trim(),
              barcode: item.newProduct.barcode?.trim() || null,
              name: item.newProduct.name.trim(),
              mainUnit: item.newProduct.mainUnit,
              minStock: item.newProduct.minStock,
              currentStock: 0,
              costPrice: roundQty(item.unitCostXml / item.conversionFactor, 4),
              requiresBatch,
              requiresExpiry,
              attributes: (item.newProduct.attributes ?? Prisma.JsonNull) as Prisma.InputJsonValue,
            },
          });

          productId = createdProd.id;
          productMainUnit = createdProd.mainUnit;
          productsCreated += 1;

          if (item.xmlUnit !== productMainUnit) {
            await tx.productUnitConversion.create({
              data: {
                companyId,
                productId: createdProd.id,
                unitCode: item.xmlUnit,
                unitName: `${item.xmlUnit} (Fator ${item.conversionFactor}x NF-e)`,
                factorToMain: item.conversionFactor,
              },
            });
          }
        } else {
          if (!productId) {
            throw new AppError("Selecione o produto de destino para vínculo", 400, "PRODUCT_REQUIRED");
          }
          const existingProd = await tx.product.findFirst({
            where: { id: productId, companyId },
            include: { unitConversions: { where: { isActive: true } } },
          });
          assertFound(existingProd, "Produto vinculado não encontrado");
          productMainUnit = existingProd.mainUnit;

          if (item.xmlUnit !== productMainUnit) {
            const existingConv = existingProd.unitConversions.find(
              (u) => u.unitCode === item.xmlUnit
            );
            if (!existingConv) {
              await tx.productUnitConversion.create({
                data: {
                  companyId,
                  productId: existingProd.id,
                  unitCode: item.xmlUnit,
                  unitName: `${item.xmlUnit} (Fator ${item.conversionFactor}x NF-e)`,
                  factorToMain: item.conversionFactor,
                },
              });
            }
          }
        }

        // Prepara lotes/movimentações
        const batchEntries =
          item.batches.length > 0
            ? item.batches
            : [{ batchNumber: null, expiryDate: null, quantity: item.quantity }];

        const unitCostMain = roundQty(item.unitCostXml / item.conversionFactor, 4);
        const reason = `Entrada via NF-e nº ${data.nfeNumber}${
          data.nfeSeries ? `/${data.nfeSeries}` : ""
        }`;

        for (const batchRow of batchEntries) {
          const useXmlUnit = item.xmlUnit !== productMainUnit;
          const movementQty = useXmlUnit
            ? batchRow.quantity
            : roundQty(batchRow.quantity * item.conversionFactor, 4);
          const movementUnitCode = useXmlUnit ? item.xmlUnit : productMainUnit;

          const movRes = await createMovementInTransaction(tx, auth, {
            productId: productId!,
            type: "INBOUND",
            quantity: movementQty,
            unitCode: movementUnitCode,
            supplierId,
            unitCost: unitCostMain,
            batchNumber: batchRow.batchNumber ?? null,
            expiryDate: batchRow.expiryDate ?? null,
            reason,
            externalRef: data.accessKey ?? null,
          });

          movementsCreated += 1;
          if (movRes.alertTriggered) alertsTriggered += 1;
        }
      }

      return {
        supplierId,
        productsCreated,
        movementsCreated,
        alertsTriggered,
      };
    });

    res.status(201).json({ summary: result });
  })
);
