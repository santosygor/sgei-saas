import { Router } from "express";
import { PERMISSIONS, approvalDecisionSchema } from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requirePermission } from "../../middleware/auth";
import { AppError, assertFound } from "../../utils/errors";
import { asyncHandler, getParam, validateBody } from "../../utils/http";
import { applyConfirmedMovementEffects } from "../movements/movements.service";

export const approvalsRouter = Router();

approvalsRouter.use(authenticate());

approvalsRouter.get(
  "/",
  requirePermission(PERMISSIONS.APPROVALS_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;

    const requests = await prisma.approvalRequest.findMany({
      where: {
        companyId,
        ...(status ? { status: status as never } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        requester: { select: { id: true, name: true, email: true } },
        reviewer: { select: { id: true, name: true, email: true } },
        movement: {
          include: {
            product: { select: { id: true, sku: true, name: true, mainUnit: true, currentStock: true } },
            supplier: { select: { id: true, name: true } },
            batch: { select: { id: true, batchNumber: true, expiryDate: true } },
          },
        },
        inventorySession: {
          select: { id: true, code: true, title: true, status: true },
        },
      },
    });

    res.json({
      approvals: requests.map((r) => ({
        ...r,
        movement: r.movement
          ? {
              ...r.movement,
              originalQuantity: Number(r.movement.originalQuantity),
              conversionFactorUsed: Number(r.movement.conversionFactorUsed),
              quantityMain: Number(r.movement.quantityMain),
              unitCost: r.movement.unitCost ? Number(r.movement.unitCost) : null,
              product: {
                ...r.movement.product,
                currentStock: Number(r.movement.product.currentStock),
              },
            }
          : null,
      })),
    });
  })
);

approvalsRouter.post(
  "/:id/decide",
  asyncHandler(async (req, res) => {
    const data = validateBody(approvalDecisionSchema, req.body);
    const auth = req.auth!;
    const companyId = auth.companyId;
    const id = getParam(req.params.id);

    const approval = await prisma.approvalRequest.findFirst({
      where: { id, companyId },
      include: {
        movement: true,
        inventorySession: { include: { items: true } },
      },
    });
    assertFound(approval, "Solicitação de aprovação não encontrada");

    if (approval.status !== "PENDING") {
      throw new AppError("Esta solicitação já foi decidida", 400, "ALREADY_DECIDED");
    }

    // Regra de permissão e bloqueio de autoaprovação (RF048, RF049, RF051, RN007)
    if (approval.approvalMode === "INDIVIDUAL_CONFIRMATION") {
      // Confirmação individual: o próprio solicitante (ou alguém com permissão) pode confirmar
      if (approval.requesterId !== auth.userId && !auth.permissions.includes(PERMISSIONS.APPROVALS_DECIDE)) {
        throw new AppError("Apenas o solicitante ou um aprovador pode confirmar", 403, "FORBIDDEN");
      }
    } else {
      // Aprovação hierárquica
      if (approval.entityType === "INVENTORY_ADJUSTMENT") {
        if (!auth.permissions.includes(PERMISSIONS.INVENTORY_APPROVE_ADJUSTMENT)) {
          throw new AppError(
            "Permissão inventory.approve_adjustment necessária",
            403,
            "FORBIDDEN"
          );
        }
      } else if (!auth.permissions.includes(PERMISSIONS.APPROVALS_DECIDE)) {
        throw new AppError("Permissão approvals.decide necessária", 403, "FORBIDDEN");
      }

      if (approval.requesterId === auth.userId) {
        throw new AppError(
          "Solicitantes não podem aprovar suas próprias solicitações em fluxos hierárquicos",
          403,
          "SELF_APPROVAL_BLOCKED"
        );
      }
    }

    if (data.decision === "REJECTED" && (!data.reason || data.reason.trim().length < 5)) {
      throw new AppError("Informe a justificativa da recusa (mín. 5 caracteres)", 400, "REASON_REQUIRED");
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedApproval = await tx.approvalRequest.update({
        where: { id: approval.id },
        data: {
          status: data.decision,
          reviewerId: auth.userId,
          reviewReason: data.reason ?? null,
          reviewedAt: new Date(),
        },
      });

      if (approval.entityType === "MOVEMENT" && approval.movement) {
        if (data.decision === "REJECTED") {
          await tx.stockMovement.update({
            where: { id: approval.movement.id },
            data: { status: "REJECTED" },
          });
        } else {
          const confirmed = await tx.stockMovement.update({
            where: { id: approval.movement.id },
            data: {
              status: "CONFIRMED",
              confirmedById: auth.userId,
              confirmedAt: new Date(),
            },
          });

          const { primaryBatchId } = await applyConfirmedMovementEffects(tx, {
            companyId,
            movementId: confirmed.id,
            productId: confirmed.productId,
            type: confirmed.type,
            quantityMain: Number(confirmed.quantityMain),
            unitCost: confirmed.unitCost ? Number(confirmed.unitCost) : null,
            batchId: confirmed.batchId,
            manualBatchSelection: confirmed.manualBatchSelection,
          });

          if (primaryBatchId && primaryBatchId !== confirmed.batchId) {
            await tx.stockMovement.update({
              where: { id: confirmed.id },
              data: { batchId: primaryBatchId },
            });
          }
        }
      }

      if (approval.entityType === "INVENTORY_ADJUSTMENT" && approval.inventorySession) {
        if (data.decision === "REJECTED") {
          await tx.inventorySession.update({
            where: { id: approval.inventorySession.id },
            data: { status: "ANALYSIS" },
          });
        } else {
          // Efetiva ajustes de inventário no saldo e gera movimentações imutáveis INVENTORY_ADJUSTMENT
          const session = approval.inventorySession;
          const itemsWithDiff = await tx.inventoryItem.findMany({
            where: { sessionId: session.id, companyId },
            include: { product: true, batch: true },
          });

          const closedAt = new Date();
          for (const item of itemsWithDiff) {
            if (item.finalQuantity === null) continue;

            // Recalcula saldo esperado até o momento exato da efetivação (considerando movimentações durante o inventário - RN009)
            const deltaMovs = await tx.stockMovement.findMany({
              where: {
                companyId,
                productId: item.productId,
                status: "CONFIRMED",
                confirmedAt: { gte: session.startedAt, lte: closedAt },
              },
              include: { allocations: true },
            });

            let netDelta = 0;
            for (const m of deltaMovs) {
              let qtyForItem = Number(m.quantityMain);
              if (item.batchId) {
                const alloc = m.allocations.find((a) => a.batchId === item.batchId);
                if (!alloc) continue;
                qtyForItem = Number(alloc.quantityMain);
              }
              if (m.type === "INBOUND" || m.type === "ADJUSTMENT_IN") netDelta += qtyForItem;
              else if (m.type === "OUTBOUND" || m.type === "ADJUSTMENT_OUT" || m.type === "DISCARD")
                netDelta -= qtyForItem;
              else if (m.type === "INVENTORY_ADJUSTMENT") netDelta += qtyForItem;
            }

            // Diferença entre o contado e o saldo no ponto de contagem + delta pós-contagem
            const currentActual = item.batchId
              ? Number(item.batch?.quantity ?? 0)
              : Number(item.product.currentStock);
            const expectedNow = Number(item.referenceStock) + netDelta;
            const adjustmentDelta = Number(item.finalQuantity) - Number(item.expectedStock);
            const targetNewStock = Math.max(0, currentActual + adjustmentDelta);
            const appliedDelta = targetNewStock - currentActual;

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
                  requestedById: approval.requesterId,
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
              data: {
                expectedStock: expectedNow,
                status: "ADJUSTED",
              },
            });
          }

          await tx.inventorySession.update({
            where: { id: session.id },
            data: {
              status: "CLOSED",
              approvedById: auth.userId,
              closedAt,
            },
          });
        }
      }

      return updatedApproval;
    });

    res.json({ approval: result });
  })
);
