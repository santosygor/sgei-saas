import { Router } from "express";
import {
  PERMISSIONS,
  computeDivergenceMetrics,
  computeExpectedStock,
  createInventorySchema,
  evaluateInventoryCount,
  registerCountSchema,
  resolveDivergenceSchema,
  roundQty,
} from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requirePermission } from "../../middleware/auth";
import { AppError, assertFound } from "../../utils/errors";
import { asyncHandler, getParam, validateBody } from "../../utils/http";

export const inventoryRouter = Router();

inventoryRouter.use(authenticate());

inventoryRouter.get(
  "/",
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const sessions = await prisma.inventorySession.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
      include: {
        createdBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
        items: { select: { status: true } },
      },
    });

    res.json({
      sessions: sessions.map((s) => ({
        id: s.id,
        code: s.code,
        title: s.title,
        blindCount: s.blindCount,
        status: s.status,
        startedAt: s.startedAt,
        closedAt: s.closedAt,
        notes: s.notes,
        createdBy: s.createdBy,
        approvedBy: s.approvedBy,
        summary: {
          totalItems: s.items.length,
          pending: s.items.filter((i) => i.status === "PENDING").length,
          recountRequired: s.items.filter(
            (i) => i.status === "RECOUNT_REQUIRED" || i.status === "THIRD_COUNT_REQUIRED"
          ).length,
          pendingAnalysis: s.items.filter((i) => i.status === "PENDING_ANALYSIS").length,
          ready: s.items.filter(
            (i) => i.status === "COUNTED_OK" || i.status === "RESOLVED" || i.status === "ADJUSTED"
          ).length,
        },
      })),
    });
  })
);

inventoryRouter.get(
  "/:id",
  requirePermission(PERMISSIONS.INVENTORY_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const session = await prisma.inventorySession.findFirst({
      where: { id: getParam(req.params.id), companyId },
      include: {
        createdBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
        approvalRequests: {
          include: {
            requester: { select: { id: true, name: true } },
            reviewer: { select: { id: true, name: true } },
          },
        },
        items: {
          orderBy: [{ product: { name: "asc" } }],
          include: {
            product: {
              select: { id: true, sku: true, barcode: true, name: true, mainUnit: true, requiresBatch: true },
            },
            batch: { select: { id: true, batchNumber: true, expiryDate: true } },
            resolvedBy: { select: { id: true, name: true } },
            counts: {
              orderBy: { round: "asc" },
              include: { countedBy: { select: { id: true, name: true } } },
            },
          },
        },
      },
    });
    assertFound(session, "Inventário não encontrado");

    const canSeeBlindExpected = req.auth!.permissions.includes(
      PERMISSIONS.INVENTORY_RESOLVE_DIVERGENCE
    );

    res.json({
      session: {
        ...session,
        items: session.items.map((item) => {
          const isCountingStage =
            item.status === "PENDING" ||
            item.status === "RECOUNT_REQUIRED" ||
            item.status === "THIRD_COUNT_REQUIRED";
          const hideExpected = session.blindCount && isCountingStage && !canSeeBlindExpected;

          return {
            ...item,
            blindMasked: hideExpected,
            referenceStock: hideExpected ? null : Number(item.referenceStock),
            expectedStock: hideExpected ? null : Number(item.expectedStock),
            finalQuantity: item.finalQuantity !== null ? Number(item.finalQuantity) : null,
            divergenceQty: hideExpected
              ? null
              : item.divergenceQty !== null
                ? Number(item.divergenceQty)
                : null,
            divergencePct: hideExpected
              ? null
              : item.divergencePct !== null
                ? Number(item.divergencePct)
                : null,
            counts: item.counts.map((c) => ({
              ...c,
              countedQuantity: Number(c.countedQuantity),
              expectedAtCount: hideExpected ? null : Number(c.expectedAtCount),
            })),
          };
        }),
      },
    });
  })
);

inventoryRouter.post(
  "/",
  requirePermission(PERMISSIONS.INVENTORY_CREATE),
  asyncHandler(async (req, res) => {
    const data = validateBody(createInventorySchema, req.body);
    const companyId = req.auth!.companyId;

    const products = await prisma.product.findMany({
      where: {
        companyId,
        isActive: true,
        ...(data.productIds && data.productIds.length > 0 ? { id: { in: data.productIds } } : {}),
      },
      include: {
        batches: {
          where: {
            OR: [{ quantity: { gt: 0 } }, { status: "ACTIVE" }],
          },
        },
      },
    });

    if (products.length === 0) {
      throw new AppError("Nenhum produto ativo selecionado para o inventário", 400, "NO_PRODUCTS");
    }

    const code = `INV-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;

    const session = await prisma.$transaction(async (tx) => {
      const created = await tx.inventorySession.create({
        data: {
          companyId,
          code,
          title: data.title,
          blindCount: Boolean(data.blindCount),
          notes: data.notes ?? null,
          status: "OPEN",
          createdById: req.auth!.userId,
        },
      });

      const itemsData: Array<{
        companyId: string;
        sessionId: string;
        productId: string;
        batchId: string | null;
        referenceStock: number;
        expectedStock: number;
      }> = [];

      for (const product of products) {
        if (product.requiresBatch) {
          if (product.batches.length === 0) {
            // Produto com lote ainda sem lotes cadastrados entra com linha sem lote para registro de 0 ou conferência
            itemsData.push({
              companyId,
              sessionId: created.id,
              productId: product.id,
              batchId: null,
              referenceStock: Number(product.currentStock),
              expectedStock: Number(product.currentStock),
            });
          } else {
            for (const batch of product.batches) {
              itemsData.push({
                companyId,
                sessionId: created.id,
                productId: product.id,
                batchId: batch.id,
                referenceStock: Number(batch.quantity),
                expectedStock: Number(batch.quantity),
              });
            }
          }
        } else {
          itemsData.push({
            companyId,
            sessionId: created.id,
            productId: product.id,
            batchId: null,
            referenceStock: Number(product.currentStock),
            expectedStock: Number(product.currentStock),
          });
        }
      }

      await tx.inventoryItem.createMany({ data: itemsData });
      return created;
    });

    res.status(201).json({ session });
  })
);

inventoryRouter.post(
  "/:id/counts",
  requirePermission(PERMISSIONS.INVENTORY_COUNT),
  asyncHandler(async (req, res) => {
    const data = validateBody(registerCountSchema, req.body);
    const companyId = req.auth!.companyId;
    const sessionId = getParam(req.params.id);

    const session = await prisma.inventorySession.findFirst({
      where: { id: sessionId, companyId },
    });
    assertFound(session, "Inventário não encontrado");

    if (session.status === "CLOSED" || session.status === "CANCELLED" || session.status === "PENDING_APPROVAL") {
      throw new AppError("Este inventário não aceita novas contagens no status atual", 400, "INVENTORY_LOCKED");
    }

    const item = await prisma.inventoryItem.findFirst({
      where: { id: data.inventoryItemId, sessionId, companyId },
      include: { counts: { orderBy: { round: "asc" } } },
    });
    assertFound(item, "Item de inventário não encontrado");

    let round: 1 | 2 | 3;
    if (item.status === "PENDING") round = 1;
    else if (item.status === "RECOUNT_REQUIRED") round = 2;
    else if (item.status === "THIRD_COUNT_REQUIRED") round = 3;
    else {
      throw new AppError(
        `Este item já foi apurado (${item.status}) e não aceita nova contagem`,
        400,
        "ITEM_NOT_COUNTABLE"
      );
    }

    const settings = await prisma.companySettings.findUnique({ where: { companyId } });
    const qtyLimit = Number(settings?.inventoryDivergenceQtyLimit ?? 0);
    const pctLimit = Number(settings?.inventoryDivergencePctLimit ?? 2);
    const allowThirdCount = settings?.allowThirdCount ?? true;

    const countedAt = new Date();

    // Reconstrói saldo esperado considerando movimentações confirmadas durante o inventário (RF059, RN009)
    const movementsDuring = await prisma.stockMovement.findMany({
      where: {
        companyId,
        productId: item.productId,
        status: "CONFIRMED",
        confirmedAt: { gte: session.startedAt, lte: countedAt },
      },
      include: { allocations: true },
    });

    const movementDeltas: Array<{ type: "INBOUND" | "OUTBOUND" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT" | "DISCARD" | "INVENTORY_ADJUSTMENT"; quantityMain: number }> = [];
    for (const m of movementsDuring) {
      if (item.batchId) {
        const alloc = m.allocations.find((a) => a.batchId === item.batchId);
        if (!alloc) continue;
        movementDeltas.push({ type: m.type, quantityMain: Number(alloc.quantityMain) });
      } else {
        movementDeltas.push({ type: m.type, quantityMain: Number(m.quantityMain) });
      }
    }

    const expectedAtCount = computeExpectedStock(Number(item.referenceStock), movementDeltas);

    const evaluation = evaluateInventoryCount({
      round,
      countedQuantity: data.countedQuantity,
      expectedQuantity: expectedAtCount,
      previousCounts: item.counts.map((c) => ({
        round: c.round,
        countedQuantity: Number(c.countedQuantity),
      })),
      qtyLimit,
      pctLimit,
      allowThirdCount,
    });

    const result = await prisma.$transaction(async (tx) => {
      const count = await tx.inventoryCount.create({
        data: {
          companyId,
          inventoryItemId: item.id,
          round,
          countedQuantity: data.countedQuantity,
          expectedAtCount,
          countedById: req.auth!.userId,
          countedAt,
          notes: data.notes ?? null,
        },
      });

      const updatedItem = await tx.inventoryItem.update({
        where: { id: item.id },
        data: {
          expectedStock: expectedAtCount,
          finalQuantity: evaluation.finalQuantity,
          divergenceQty: evaluation.divergenceQty,
          divergencePct: evaluation.divergencePct,
          status: evaluation.nextStatus,
        },
      });

      const allItems = await tx.inventoryItem.findMany({
        where: { sessionId },
        select: { status: true },
      });

      const hasPendingAnalysis = allItems.some((i) => i.status === "PENDING_ANALYSIS");
      const hasUncounted = allItems.some(
        (i) =>
          i.status === "PENDING" ||
          i.status === "RECOUNT_REQUIRED" ||
          i.status === "THIRD_COUNT_REQUIRED"
      );

      const nextSessionStatus = !hasUncounted && hasPendingAnalysis ? "ANALYSIS" : "COUNTING";
      await tx.inventorySession.update({
        where: { id: sessionId },
        data: { status: nextSessionStatus },
      });

      return { count, item: updatedItem, evaluation };
    });

    res.status(201).json(result);
  })
);

inventoryRouter.post(
  "/:id/items/:itemId/resolve",
  requirePermission(PERMISSIONS.INVENTORY_RESOLVE_DIVERGENCE),
  asyncHandler(async (req, res) => {
    const data = validateBody(resolveDivergenceSchema, req.body);
    const companyId = req.auth!.companyId;
    const sessionId = getParam(req.params.id);
    const itemId = getParam(req.params.itemId);

    const item = await prisma.inventoryItem.findFirst({
      where: { id: itemId, sessionId, companyId },
    });
    assertFound(item, "Item de inventário não encontrado");

    if (item.status !== "PENDING_ANALYSIS") {
      throw new AppError(
        "Apenas itens em análise de divergência podem ser resolvidos manualmente",
        400,
        "INVALID_ITEM_STATUS"
      );
    }

    const metrics = computeDivergenceMetrics(data.finalQuantity, Number(item.expectedStock));

    const updated = await prisma.inventoryItem.update({
      where: { id: itemId },
      data: {
        finalQuantity: roundQty(data.finalQuantity, 4),
        divergenceQty: metrics.divergenceQty,
        divergencePct: metrics.divergencePct,
        status: "RESOLVED",
        resolutionReason: data.resolutionReason,
        resolvedById: req.auth!.userId,
        resolvedAt: new Date(),
      },
    });

    res.json({ item: updated });
  })
);

inventoryRouter.post(
  "/:id/finalize",
  requirePermission(PERMISSIONS.INVENTORY_CREATE),
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const companyId = auth.companyId;
    const sessionId = getParam(req.params.id);

    const session = await prisma.inventorySession.findFirst({
      where: { id: sessionId, companyId },
      include: { items: { include: { product: true, batch: true } } },
    });
    assertFound(session, "Inventário não encontrado");

    if (session.status === "CLOSED" || session.status === "CANCELLED" || session.status === "PENDING_APPROVAL") {
      throw new AppError("Inventário já finalizado ou aguardando aprovação", 400, "INVALID_STATUS");
    }

    const blocking = session.items.filter(
      (i) => i.status !== "COUNTED_OK" && i.status !== "RESOLVED"
    );
    if (blocking.length > 0) {
      throw new AppError(
        `Existem ${blocking.length} item(ns) ainda pendentes de contagem, recontagem ou análise de divergência`,
        400,
        "ITEMS_UNRESOLVED"
      );
    }

    const settings = await prisma.companySettings.findUnique({ where: { companyId } });
    const approvalMode = settings?.inventoryApprovalMode ?? "HIERARCHICAL_APPROVAL";

    if (approvalMode === "NONE") {
      const closedAt = new Date();
      await prisma.$transaction(async (tx) => {
        for (const item of session.items) {
          if (item.finalQuantity === null) continue;
          const currentActual = item.batchId
            ? Number(item.batch?.quantity ?? 0)
            : Number(item.product.currentStock);
          const adjustmentDelta = Number(item.finalQuantity) - Number(item.expectedStock);
          const targetNewStock = Math.max(0, currentActual + adjustmentDelta);
          const appliedDelta = roundQty(targetNewStock - currentActual, 4);

          if (appliedDelta !== 0) {
            await tx.stockMovement.create({
              data: {
                companyId,
                productId: item.productId,
                batchId: item.batchId,
                type: "INVENTORY_ADJUSTMENT",
                status: "CONFIRMED",
                originalUnit: item.product.mainUnit,
                originalQuantity: appliedDelta,
                conversionFactorUsed: 1,
                quantityMain: appliedDelta,
                reason: `Ajuste de inventário ${session.code}`,
                requestedById: auth.userId,
                confirmedById: auth.userId,
                confirmedAt: closedAt,
              },
            });

            await tx.product.update({
              where: { id: item.productId },
              data: { currentStock: { increment: appliedDelta } },
            });

            if (item.batchId) {
              await tx.batch.update({
                where: { id: item.batchId },
                data: { quantity: { increment: appliedDelta } },
              });
            }
          }

          await tx.inventoryItem.update({
            where: { id: item.id },
            data: { status: "ADJUSTED" },
          });
        }

        await tx.inventorySession.update({
          where: { id: sessionId },
          data: {
            status: "CLOSED",
            approvedById: auth.userId,
            closedAt,
          },
        });
      });

      return res.json({ status: "CLOSED", message: "Inventário encerrado e ajustes aplicados" });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const sess = await tx.inventorySession.update({
        where: { id: sessionId },
        data: { status: "PENDING_APPROVAL" },
      });

      await tx.approvalRequest.create({
        data: {
          companyId,
          entityType: "INVENTORY_ADJUSTMENT",
          inventorySessionId: sessionId,
          approvalMode,
          status: "PENDING",
          requesterId: auth.userId,
          requestReason: `Solicitação de efetivação dos ajustes do inventário ${session.code}`,
        },
      });

      return sess;
    });

    res.json({
      status: updated.status,
      message: "Inventário encaminhado para aprovação de ajustes",
    });
  })
);
