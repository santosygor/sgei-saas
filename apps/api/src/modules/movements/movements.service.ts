import { Prisma, MovementType, ApprovalMode } from "@prisma/client";
import {
  allocateBatchesFefo,
  convertToMainUnit,
  isBatchExpired,
  roundQty,
  PERMISSIONS,
  PermissionCode,
} from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { AppError, assertFound } from "../../utils/errors";
import { AuthContext } from "../../middleware/auth";

export interface CreateMovementInput {
  productId: string;
  type: "INBOUND" | "OUTBOUND" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT" | "DISCARD";
  quantity: number;
  unitCode: string;
  supplierId?: string | null;
  unitCost?: number | null;
  batchNumber?: string | null;
  expiryDate?: string | null;
  batchId?: string | null;
  manualBatchSelection?: boolean;
  manualBatchReason?: string | null;
  reason?: string | null;
  externalRef?: string | null;
}

const MOVEMENT_PERMISSION_MAP: Record<CreateMovementInput["type"], PermissionCode> = {
  INBOUND: PERMISSIONS.STOCK_INBOUND,
  OUTBOUND: PERMISSIONS.STOCK_OUTBOUND,
  ADJUSTMENT_IN: PERMISSIONS.STOCK_ADJUST,
  ADJUSTMENT_OUT: PERMISSIONS.STOCK_ADJUST,
  DISCARD: PERMISSIONS.BATCHES_DISCARD,
};

export function getRequiredPermissionForMovement(type: CreateMovementInput["type"]): PermissionCode {
  return MOVEMENT_PERMISSION_MAP[type];
}

/**
 * Executa os efeitos reais no estoque (Product + Batch + Allocations) dentro de uma transação Prisma.
 * Garante atomicidade e impede saldo negativo sob concorrência (RNF006, RNF007, RN003).
 */
export async function applyConfirmedMovementEffects(
  tx: Prisma.TransactionClient,
  params: {
    companyId: string;
    movementId: string;
    productId: string;
    type: MovementType;
    quantityMain: number;
    unitCost?: number | null;
    batchId?: string | null;
    batchNumber?: string | null;
    expiryDate?: Date | null;
    manualBatchSelection?: boolean;
  }
) {
  const { companyId, movementId, productId, type, quantityMain } = params;
  const qty = roundQty(quantityMain, 4);

  const product = await tx.product.findFirst({
    where: { id: productId, companyId },
  });
  assertFound(product, "Produto não encontrado");

  if (!product.isActive) {
    throw new AppError("Produto inativo não pode ser movimentado", 400, "PRODUCT_INACTIVE");
  }

  // 1. ENTRADAS E AJUSTES POSITIVOS
  if (type === "INBOUND" || type === "ADJUSTMENT_IN") {
    let targetBatchId = params.batchId ?? null;

    if (product.requiresBatch) {
      if (targetBatchId) {
        const batch = await tx.batch.findFirst({
          where: { id: targetBatchId, companyId, productId },
        });
        assertFound(batch, "Lote informado não encontrado");

        await tx.batch.update({
          where: { id: batch.id },
          data: {
            quantity: { increment: qty },
            status: isBatchExpired(batch.expiryDate) ? "EXPIRED" : "ACTIVE",
          },
        });
      } else {
        const batchNum = params.batchNumber?.trim();
        if (!batchNum) {
          throw new AppError("Número do lote é obrigatório para este produto", 400, "BATCH_REQUIRED");
        }
        if (product.requiresExpiry && !params.expiryDate) {
          throw new AppError("Data de validade é obrigatória para este produto", 400, "EXPIRY_REQUIRED");
        }

        const existingBatch = await tx.batch.findUnique({
          where: {
            companyId_productId_batchNumber: {
              companyId,
              productId,
              batchNumber: batchNum,
            },
          },
        });

        if (existingBatch) {
          const updatedBatch = await tx.batch.update({
            where: { id: existingBatch.id },
            data: {
              quantity: { increment: qty },
              expiryDate: params.expiryDate ?? existingBatch.expiryDate,
              status: isBatchExpired(params.expiryDate ?? existingBatch.expiryDate)
                ? "EXPIRED"
                : "ACTIVE",
            },
          });
          targetBatchId = updatedBatch.id;
        } else {
          const createdBatch = await tx.batch.create({
            data: {
              companyId,
              productId,
              batchNumber: batchNum,
              expiryDate: params.expiryDate ?? null,
              quantity: qty,
              status: isBatchExpired(params.expiryDate ?? null) ? "EXPIRED" : "ACTIVE",
            },
          });
          targetBatchId = createdBatch.id;
        }
      }

      if (targetBatchId) {
        const b = await tx.batch.findUnique({ where: { id: targetBatchId } });
        await tx.stockMovementAllocation.create({
          data: {
            movementId,
            batchId: targetBatchId,
            quantityMain: qty,
            expiryDateSnapshot: b?.expiryDate ?? null,
          },
        });
      }
    }

    // Atualiza custo médio ponderado na entrada se informado
    let nextCostPrice = Number(product.costPrice);
    if (type === "INBOUND" && params.unitCost != null && params.unitCost >= 0) {
      const currentStock = Number(product.currentStock);
      const totalBefore = currentStock * nextCostPrice;
      const totalAdded = qty * params.unitCost;
      const newStock = currentStock + qty;
      if (newStock > 0) {
        nextCostPrice = roundQty((totalBefore + totalAdded) / newStock, 4);
      }
    }

    await tx.product.update({
      where: { id: productId },
      data: {
        currentStock: { increment: qty },
        costPrice: nextCostPrice,
        ...(targetBatchId ? {} : {}),
      },
    });

    return { primaryBatchId: targetBatchId };
  }

  // 2. SAÍDAS, AJUSTES NEGATIVOS E DESCARTE
  // Atualização atômica condicional no produto impede saldo negativo sob concorrência (RN003 / RNF007)
  const productDec = await tx.product.updateMany({
    where: {
      id: productId,
      companyId,
      isActive: true,
      currentStock: { gte: qty },
    },
    data: {
      currentStock: { decrement: qty },
    },
  });

  if (productDec.count === 0) {
    throw new AppError(
      `Saldo insuficiente para o produto "${product.name}". Disponível: ${Number(product.currentStock)} ${product.mainUnit}`,
      409,
      "INSUFFICIENT_STOCK"
    );
  }

  let primaryBatchId: string | null = params.batchId ?? null;

  if (product.requiresBatch) {
    if (type === "DISCARD") {
      if (!params.batchId) {
        throw new AppError("Selecione o lote para registrar o descarte", 400, "BATCH_REQUIRED_FOR_DISCARD");
      }
      const batch = await tx.batch.findFirst({
        where: { id: params.batchId, companyId, productId },
      });
      assertFound(batch, "Lote não encontrado");

      const batchDec = await tx.batch.updateMany({
        where: { id: batch.id, companyId, quantity: { gte: qty } },
        data: { quantity: { decrement: qty } },
      });
      if (batchDec.count === 0) {
        throw new AppError("Quantidade insuficiente no lote para descarte", 409, "INSUFFICIENT_BATCH_STOCK");
      }

      const refreshed = await tx.batch.findUnique({ where: { id: batch.id } });
      if (refreshed && Number(refreshed.quantity) <= 0) {
        await tx.batch.update({
          where: { id: batch.id },
          data: { status: "DISCARDED" },
        });
      }

      await tx.stockMovementAllocation.create({
        data: {
          movementId,
          batchId: batch.id,
          quantityMain: qty,
          expiryDateSnapshot: batch.expiryDate,
        },
      });
      primaryBatchId = batch.id;
    } else if (params.manualBatchSelection && params.batchId) {
      // Seleção manual de lote (RF043) - bloqueia lote vencido em saída comercial (RF044)
      const batch = await tx.batch.findFirst({
        where: { id: params.batchId, companyId, productId },
      });
      assertFound(batch, "Lote selecionado não encontrado");

      if (type === "OUTBOUND" && isBatchExpired(batch.expiryDate)) {
        throw new AppError(
          `Lote ${batch.batchNumber} está vencido e bloqueado para saída comercial`,
          400,
          "BATCH_EXPIRED_BLOCKED"
        );
      }

      const batchDec = await tx.batch.updateMany({
        where: { id: batch.id, companyId, quantity: { gte: qty } },
        data: { quantity: { decrement: qty } },
      });
      if (batchDec.count === 0) {
        throw new AppError(
          `Saldo insuficiente no lote ${batch.batchNumber}. Disponível: ${Number(batch.quantity)}`,
          409,
          "INSUFFICIENT_BATCH_STOCK"
        );
      }

      const refreshed = await tx.batch.findUnique({ where: { id: batch.id } });
      if (refreshed && Number(refreshed.quantity) <= 0) {
        await tx.batch.update({ where: { id: batch.id }, data: { status: "DEPLETED" } });
      }

      await tx.stockMovementAllocation.create({
        data: {
          movementId,
          batchId: batch.id,
          quantityMain: qty,
          expiryDateSnapshot: batch.expiryDate,
        },
      });
      primaryBatchId = batch.id;
    } else if (params.batchId && type === "ADJUSTMENT_OUT") {
      const batch = await tx.batch.findFirst({
        where: { id: params.batchId, companyId, productId },
      });
      assertFound(batch, "Lote informado não encontrado");

      const batchDec = await tx.batch.updateMany({
        where: { id: batch.id, companyId, quantity: { gte: qty } },
        data: { quantity: { decrement: qty } },
      });
      if (batchDec.count === 0) {
        throw new AppError("Saldo insuficiente no lote selecionado", 409, "INSUFFICIENT_BATCH_STOCK");
      }

      await tx.stockMovementAllocation.create({
        data: {
          movementId,
          batchId: batch.id,
          quantityMain: qty,
          expiryDateSnapshot: batch.expiryDate,
        },
      });
      primaryBatchId = batch.id;
    } else {
      // Seleção automática FEFO (RF042)
      const batches = await tx.batch.findMany({
        where: { companyId, productId, quantity: { gt: 0 }, status: "ACTIVE" },
        orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
      });

      const fefo = allocateBatchesFefo(
        batches.map((b) => ({
          id: b.id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          quantity: Number(b.quantity),
          status: b.status,
          createdAt: b.createdAt,
        })),
        qty
      );

      if (fefo.shortBy > 0) {
        throw new AppError(
          `Saldo válido em lotes não vencidos insuficiente para saída FEFO (faltam ${fefo.shortBy} ${product.mainUnit})`,
          409,
          "INSUFFICIENT_VALID_BATCH_STOCK"
        );
      }

      for (const alloc of fefo.allocations) {
        const dec = await tx.batch.updateMany({
          where: { id: alloc.batchId, companyId, quantity: { gte: alloc.quantity } },
          data: { quantity: { decrement: alloc.quantity } },
        });
        if (dec.count === 0) {
          throw new AppError(
            "Conflito de concorrência no lote selecionado. Tente novamente.",
            409,
            "CONCURRENT_STOCK_CONFLICT"
          );
        }

        const refreshed = await tx.batch.findUnique({ where: { id: alloc.batchId } });
        if (refreshed && Number(refreshed.quantity) <= 0) {
          await tx.batch.update({ where: { id: alloc.batchId }, data: { status: "DEPLETED" } });
        }

        await tx.stockMovementAllocation.create({
          data: {
            movementId,
            batchId: alloc.batchId,
            quantityMain: alloc.quantity,
            expiryDateSnapshot: alloc.expiryDate,
          },
        });
      }

      primaryBatchId = fefo.allocations[0]?.batchId ?? null;
    }
  }

  return { primaryBatchId };
}

export async function createMovementInTransaction(
  tx: Prisma.TransactionClient,
  auth: AuthContext,
  input: CreateMovementInput
) {
  const requiredPerm = getRequiredPermissionForMovement(input.type);
  if (!auth.permissions.includes(requiredPerm)) {
    throw new AppError("Permissão insuficiente para este tipo de movimentação", 403, "FORBIDDEN", {
      required: requiredPerm,
    });
  }

  if (input.manualBatchSelection) {
    if (!auth.permissions.includes(PERMISSIONS.BATCHES_MANUAL_SELECT)) {
      throw new AppError(
        "Você não possui permissão para selecionar lotes manualmente",
        403,
        "FORBIDDEN"
      );
    }
    if (!input.batchId) {
      throw new AppError("Selecione o lote para seleção manual", 400, "BATCH_ID_REQUIRED");
    }
    if (!input.manualBatchReason || input.manualBatchReason.trim().length < 5) {
      throw new AppError(
        "Justificativa obrigatória (mín. 5 caracteres) para seleção manual de lote",
        400,
        "MANUAL_BATCH_REASON_REQUIRED"
      );
    }
  }

  const companyId = auth.companyId;
  const product = await tx.product.findFirst({
    where: { id: input.productId, companyId },
    include: { unitConversions: { where: { isActive: true } } },
  });
  assertFound(product, "Produto não encontrado");

  if (!product.isActive) {
    throw new AppError("Produto inativo não pode receber movimentações", 400, "PRODUCT_INACTIVE");
  }

  if (input.supplierId) {
    const supplier = await tx.supplier.findFirst({
      where: { id: input.supplierId, companyId, isActive: true },
    });
    assertFound(supplier, "Fornecedor não encontrado ou inativo");
  }

  // Conversão automática de unidade (RF024, RF025)
  let factorToMain = 1;
  if (input.unitCode !== product.mainUnit) {
    const conv = product.unitConversions.find((u) => u.unitCode === input.unitCode);
    if (!conv) {
      throw new AppError(
        `Unidade "${input.unitCode}" não configurada para o produto ${product.name}`,
        400,
        "INVALID_UNIT"
      );
    }
    factorToMain = Number(conv.factorToMain);
  }

  const quantityMain = convertToMainUnit(input.quantity, factorToMain);

  // Carrega regra operacional configurada na empresa (RF046-RF049)
  const rule = await tx.movementRuleConfig.findUnique({
    where: {
      companyId_movementType: {
        companyId,
        movementType: input.type,
      },
    },
  });

  const requireReason =
    rule?.requireReason ||
    input.type === "ADJUSTMENT_IN" ||
    input.type === "ADJUSTMENT_OUT" ||
    input.type === "DISCARD";

  if (requireReason && (!input.reason || input.reason.trim().length < 5)) {
    throw new AppError(
      "Justificativa obrigatória (mín. 5 caracteres) para este tipo de movimentação",
      400,
      "REASON_REQUIRED"
    );
  }

  // Validação prévia de lote em entradas
  let parsedExpiry: Date | null = null;
  if (input.expiryDate) {
    parsedExpiry = new Date(input.expiryDate);
    if (Number.isNaN(parsedExpiry.getTime())) {
      throw new AppError("Data de validade inválida", 400, "INVALID_EXPIRY_DATE");
    }
  }

  if ((input.type === "INBOUND" || input.type === "ADJUSTMENT_IN") && product.requiresBatch) {
    if (!input.batchId && !input.batchNumber?.trim()) {
      throw new AppError("Informe o número do lote para este produto", 400, "BATCH_REQUIRED");
    }
    if (!input.batchId && product.requiresExpiry && !parsedExpiry) {
      throw new AppError("Informe a data de validade do lote", 400, "EXPIRY_REQUIRED");
    }
  }

  let effectiveApprovalMode: ApprovalMode = rule?.approvalMode ?? "NONE";
  if (
    effectiveApprovalMode !== "NONE" &&
    rule?.quantityThreshold !== null &&
    rule?.quantityThreshold !== undefined &&
    quantityMain <= Number(rule.quantityThreshold)
  ) {
    effectiveApprovalMode = "NONE";
  }

  const initialStatus =
    effectiveApprovalMode === "NONE"
      ? "CONFIRMED"
      : effectiveApprovalMode === "INDIVIDUAL_CONFIRMATION"
        ? "PENDING_CONFIRMATION"
        : "PENDING_APPROVAL";

  const alertTriggered =
    rule?.alertThreshold !== null &&
    rule?.alertThreshold !== undefined &&
    quantityMain >= Number(rule.alertThreshold);

  let preBatchId = input.batchId ?? null;
  if (
    !preBatchId &&
    (input.type === "INBOUND" || input.type === "ADJUSTMENT_IN") &&
    product.requiresBatch &&
    input.batchNumber?.trim()
  ) {
    const existing = await tx.batch.findUnique({
      where: {
        companyId_productId_batchNumber: {
          companyId,
          productId: product.id,
          batchNumber: input.batchNumber.trim(),
        },
      },
    });
    if (existing) {
      preBatchId = existing.id;
    } else {
      const createdBatch = await tx.batch.create({
        data: {
          companyId,
          productId: product.id,
          batchNumber: input.batchNumber.trim(),
          expiryDate: parsedExpiry,
          quantity: 0,
          status: isBatchExpired(parsedExpiry) ? "EXPIRED" : "ACTIVE",
        },
      });
      preBatchId = createdBatch.id;
    }
  }

  const created = await tx.stockMovement.create({
    data: {
      companyId,
      productId: product.id,
      supplierId: input.supplierId ?? null,
      batchId: preBatchId,
      type: input.type,
      status: initialStatus,
      originalUnit: input.unitCode,
      originalQuantity: input.quantity,
      conversionFactorUsed: factorToMain,
      quantityMain,
      unitCost: input.unitCost ?? null,
      reason: input.reason ?? null,
      manualBatchSelection: Boolean(input.manualBatchSelection),
      manualBatchReason: input.manualBatchReason ?? null,
      externalRef: input.externalRef ?? null,
      requestedById: auth.userId,
      confirmedById: initialStatus === "CONFIRMED" ? auth.userId : null,
      confirmedAt: initialStatus === "CONFIRMED" ? new Date() : null,
    },
  });

  if (initialStatus === "CONFIRMED") {
    const { primaryBatchId } = await applyConfirmedMovementEffects(tx, {
      companyId,
      movementId: created.id,
      productId: product.id,
      type: input.type,
      quantityMain,
      unitCost: input.unitCost ?? null,
      batchId: preBatchId,
      batchNumber: input.batchNumber ?? null,
      expiryDate: parsedExpiry,
      manualBatchSelection: Boolean(input.manualBatchSelection),
    });

    if (primaryBatchId && primaryBatchId !== created.batchId) {
      await tx.stockMovement.update({
        where: { id: created.id },
        data: { batchId: primaryBatchId },
      });
    }
  } else {
    await tx.approvalRequest.create({
      data: {
        companyId,
        entityType: "MOVEMENT",
        movementId: created.id,
        approvalMode: effectiveApprovalMode,
        status: "PENDING",
        requesterId: auth.userId,
        requestReason: input.reason ?? null,
      },
    });
  }

  const movement = await tx.stockMovement.findUnique({
    where: { id: created.id },
    include: {
      product: { select: { id: true, sku: true, name: true, mainUnit: true, currentStock: true } },
      supplier: { select: { id: true, name: true } },
      batch: { select: { id: true, batchNumber: true, expiryDate: true } },
      allocations: { include: { batch: { select: { id: true, batchNumber: true, expiryDate: true } } } },
      requestedBy: { select: { id: true, name: true } },
      confirmedBy: { select: { id: true, name: true } },
      approvalRequest: true,
    },
  });

  return { movement, alertTriggered };
}

export async function createStockMovement(auth: AuthContext, input: CreateMovementInput) {
  return prisma.$transaction((tx) => createMovementInTransaction(tx, auth, input));
}

export async function createBatchStockMovements(auth: AuthContext, items: CreateMovementInput[]) {
  return prisma.$transaction(async (tx) => {
    const results = [];
    for (const item of items) {
      results.push(await createMovementInTransaction(tx, auth, item));
    }
    return {
      movements: results.map((r) => r.movement),
      alertCount: results.filter((r) => r.alertTriggered).length,
    };
  });
}

export async function previewFefoAllocation(
  auth: AuthContext,
  input: { productId: string; quantity: number; unitCode: string }
) {
  const companyId = auth.companyId;
  const product = await prisma.product.findFirst({
    where: { id: input.productId, companyId, isActive: true },
    include: {
      unitConversions: { where: { isActive: true } },
      batches: {
        where: { quantity: { gt: 0 }, status: "ACTIVE" },
        orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
      },
    },
  });
  assertFound(product, "Produto não encontrado");

  let factorToMain = 1;
  if (input.unitCode !== product.mainUnit) {
    const conv = product.unitConversions.find((u) => u.unitCode === input.unitCode);
    if (!conv) {
      throw new AppError(`Unidade "${input.unitCode}" não configurada`, 400, "INVALID_UNIT");
    }
    factorToMain = Number(conv.factorToMain);
  }

  const quantityMain = convertToMainUnit(input.quantity, factorToMain);
  const currentStock = Number(product.currentStock);

  if (!product.requiresBatch) {
    return {
      quantityMain,
      factorToMain,
      mainUnit: product.mainUnit,
      currentStock,
      requiresBatch: false,
      allocations: [],
      shortBy: currentStock < quantityMain ? roundQty(quantityMain - currentStock, 4) : 0,
    };
  }

  const fefo = allocateBatchesFefo(
    product.batches.map((b) => ({
      id: b.id,
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate,
      quantity: Number(b.quantity),
      status: b.status,
      createdAt: b.createdAt,
    })),
    quantityMain
  );

  return {
    quantityMain,
    factorToMain,
    mainUnit: product.mainUnit,
    currentStock,
    requiresBatch: true,
    allocations: fefo.allocations,
    shortBy: fefo.shortBy,
  };
}
