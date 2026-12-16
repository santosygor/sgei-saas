export function roundQty(value: number, decimals = 4): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function convertToMainUnit(quantity: number, factorToMain: number): number {
  if (quantity <= 0) {
    throw new Error("Quantidade deve ser maior que zero.");
  }
  if (factorToMain <= 0) {
    throw new Error("Fator de conversão deve ser maior que zero.");
  }
  return roundQty(quantity * factorToMain, 4);
}

export interface BatchCandidate {
  id: string;
  batchNumber: string;
  expiryDate: Date | string | null;
  quantity: number;
  status: "ACTIVE" | "EXPIRED" | "DEPLETED" | "DISCARDED";
  createdAt: Date | string;
}

export interface FefoAllocation {
  batchId: string;
  batchNumber: string;
  quantity: number;
  expiryDate: Date | null;
}

export function isBatchExpired(expiryDate: Date | string | null, referenceDate = new Date()): boolean {
  if (!expiryDate) return false;
  const exp = typeof expiryDate === "string" ? new Date(expiryDate) : expiryDate;
  const startOfToday = new Date(
    Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate())
  );
  const expDay = new Date(Date.UTC(exp.getUTCFullYear(), exp.getUTCMonth(), exp.getUTCDate()));
  return expDay.getTime() < startOfToday.getTime();
}

/**
 * Seleciona lotes automaticamente por FEFO (First-Expired, First-Out).
 * Bloqueia lotes vencidos para utilização comercial (RF044).
 */
export function allocateBatchesFefo(
  batches: readonly BatchCandidate[],
  requiredQuantity: number,
  referenceDate = new Date()
): { allocations: FefoAllocation[]; totalAllocated: number; shortBy: number } {
  const needed = roundQty(requiredQuantity, 4);
  if (needed <= 0) {
    throw new Error("Quantidade solicitada deve ser positiva.");
  }

  const eligible = batches
    .filter((b) => b.status === "ACTIVE" && b.quantity > 0 && !isBatchExpired(b.expiryDate, referenceDate))
    .map((b) => ({
      ...b,
      expTime: b.expiryDate ? new Date(b.expiryDate).getTime() : Number.POSITIVE_INFINITY,
      createdTime: new Date(b.createdAt).getTime(),
    }))
    .sort((a, b) => {
      if (a.expTime !== b.expTime) {
        return a.expTime - b.expTime;
      }
      return a.createdTime - b.createdTime;
    });

  const allocations: FefoAllocation[] = [];
  let remaining = needed;

  for (const batch of eligible) {
    if (remaining <= 0) break;
    const take = roundQty(Math.min(batch.quantity, remaining), 4);
    if (take > 0) {
      allocations.push({
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        quantity: take,
        expiryDate: batch.expiryDate ? new Date(batch.expiryDate) : null,
      });
      remaining = roundQty(remaining - take, 4);
    }
  }

  const totalAllocated = roundQty(needed - remaining, 4);
  return {
    allocations,
    totalAllocated,
    shortBy: roundQty(remaining, 4),
  };
}

export type MovementSignType =
  | "INBOUND"
  | "OUTBOUND"
  | "ADJUSTMENT_IN"
  | "ADJUSTMENT_OUT"
  | "DISCARD"
  | "INVENTORY_ADJUSTMENT";

export interface MovementDeltaInput {
  type: MovementSignType;
  quantityMain: number; // positivo sempre para movimentos normais; INVENTORY_ADJUSTMENT pode ser assinado ou tratado conforme valor
}

export function getSignedMovementDelta(type: MovementSignType, quantityMain: number): number {
  switch (type) {
    case "INBOUND":
    case "ADJUSTMENT_IN":
      return roundQty(Math.abs(quantityMain), 4);
    case "OUTBOUND":
    case "ADJUSTMENT_OUT":
    case "DISCARD":
      return roundQty(-Math.abs(quantityMain), 4);
    case "INVENTORY_ADJUSTMENT":
      return roundQty(quantityMain, 4);
  }
}

/**
 * Reconstrói o saldo esperado durante um inventário considerando o saldo de referência
 * e movimentações confirmadas entre a abertura e o ponto de corte (ADR-001 item 4 e 5).
 */
export function computeExpectedStock(
  referenceStock: number,
  movements: readonly MovementDeltaInput[]
): number {
  let expected = referenceStock;
  for (const m of movements) {
    expected += getSignedMovementDelta(m.type, m.quantityMain);
  }
  return roundQty(expected, 4);
}

export interface DivergenceEvaluationInput {
  round: 1 | 2 | 3;
  countedQuantity: number;
  expectedQuantity: number;
  previousCounts: Array<{ round: number; countedQuantity: number }>;
  qtyLimit: number;
  pctLimit: number;
  allowThirdCount: boolean;
}

export interface DivergenceEvaluationResult {
  divergenceQty: number;
  divergencePct: number;
  exceedsLimit: boolean;
  nextStatus: "COUNTED_OK" | "RECOUNT_REQUIRED" | "THIRD_COUNT_REQUIRED" | "PENDING_ANALYSIS";
  finalQuantity: number | null;
}

export function computeDivergenceMetrics(countedQuantity: number, expectedQuantity: number): {
  divergenceQty: number;
  divergencePct: number;
} {
  const divergenceQty = roundQty(countedQuantity - expectedQuantity, 4);
  const absDiff = Math.abs(divergenceQty);

  let divergencePct = 0;
  if (absDiff === 0) {
    divergencePct = 0;
  } else if (expectedQuantity === 0) {
    divergencePct = 100;
  } else {
    divergencePct = roundQty((absDiff / Math.abs(expectedQuantity)) * 100, 2);
  }

  return { divergenceQty, divergencePct };
}

/**
 * Avalia contagens de inventário (1ª, 2ª e 3ª contagem) conforme RN011, RN012 e ADR-001 (itens 1, 2 e 3).
 */
export function evaluateInventoryCount(input: DivergenceEvaluationInput): DivergenceEvaluationResult {
  const counted = roundQty(input.countedQuantity, 4);
  const expected = roundQty(input.expectedQuantity, 4);
  const { divergenceQty, divergencePct } = computeDivergenceMetrics(counted, expected);
  const absDiff = Math.abs(divergenceQty);
  const exceedsLimit = absDiff > input.qtyLimit || divergencePct > input.pctLimit;

  if (input.round === 1) {
    if (!exceedsLimit) {
      return {
        divergenceQty,
        divergencePct,
        exceedsLimit: false,
        nextStatus: "COUNTED_OK",
        finalQuantity: counted,
      };
    }
    return {
      divergenceQty,
      divergencePct,
      exceedsLimit: true,
      nextStatus: "RECOUNT_REQUIRED",
      finalQuantity: null,
    };
  }

  if (input.round === 2) {
    const first = input.previousCounts.find((c) => c.round === 1);
    const firstQty = first ? roundQty(first.countedQuantity, 4) : null;

    if (firstQty !== null && firstQty === counted) {
      return {
        divergenceQty,
        divergencePct,
        exceedsLimit,
        nextStatus: "COUNTED_OK",
        finalQuantity: counted,
      };
    }

    if (input.allowThirdCount) {
      return {
        divergenceQty,
        divergencePct,
        exceedsLimit,
        nextStatus: "THIRD_COUNT_REQUIRED",
        finalQuantity: null,
      };
    }

    return {
      divergenceQty,
      divergencePct,
      exceedsLimit,
      nextStatus: "PENDING_ANALYSIS",
      finalQuantity: null,
    };
  }

  // Round 3: maioria 2 de 3 ou análise manual
  const r1 = input.previousCounts.find((c) => c.round === 1);
  const r2 = input.previousCounts.find((c) => c.round === 2);
  const q1 = r1 ? roundQty(r1.countedQuantity, 4) : null;
  const q2 = r2 ? roundQty(r2.countedQuantity, 4) : null;

  if ((q1 !== null && counted === q1) || (q2 !== null && counted === q2)) {
    const metrics = computeDivergenceMetrics(counted, expected);
    return {
      divergenceQty: metrics.divergenceQty,
      divergencePct: metrics.divergencePct,
      exceedsLimit,
      nextStatus: "COUNTED_OK",
      finalQuantity: counted,
    };
  }

  return {
    divergenceQty,
    divergencePct,
    exceedsLimit,
    nextStatus: "PENDING_ANALYSIS",
    finalQuantity: null,
  };
}

export type ExpiryBucket =
  | "EXPIRED"
  | "DAYS_0_15"
  | "DAYS_16_30"
  | "DAYS_31_60"
  | "OVER_60"
  | "NO_EXPIRY";

export function getDaysToExpiry(expiryDate: Date | string | null, referenceDate = new Date()): number | null {
  if (!expiryDate) return null;
  const exp = typeof expiryDate === "string" ? new Date(expiryDate) : expiryDate;
  const startOfToday = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  );
  const expDay = Date.UTC(exp.getUTCFullYear(), exp.getUTCMonth(), exp.getUTCDate());
  return Math.round((expDay - startOfToday) / 86400000);
}

export function getExpiryBucket(expiryDate: Date | string | null, referenceDate = new Date()): ExpiryBucket {
  const days = getDaysToExpiry(expiryDate, referenceDate);
  if (days === null) return "NO_EXPIRY";
  if (days < 0) return "EXPIRED";
  if (days <= 15) return "DAYS_0_15";
  if (days <= 30) return "DAYS_16_30";
  if (days <= 60) return "DAYS_31_60";
  return "OVER_60";
}

export interface ReplenishmentSuggestion {
  avgDailyConsumption: number;
  coverageDays: number | null;
  suggestedOrderQty: number;
  needsReorder: boolean;
  riskLevel: "OUT_OF_STOCK" | "CRITICAL" | "LOW" | "OK";
}

/**
 * Calcula giro médio de 30 dias, dias de cobertura e sugestão de compra (Consys-inspired).
 */
export function computeReplenishmentSuggestion(params: {
  currentStock: number;
  minStock: number;
  totalOutbound30d: number;
  targetCoverageDays?: number;
}): ReplenishmentSuggestion {
  const targetDays = params.targetCoverageDays ?? 30;
  const current = roundQty(Math.max(0, params.currentStock), 4);
  const min = roundQty(Math.max(0, params.minStock), 4);
  const avgDaily = roundQty(Math.max(0, params.totalOutbound30d) / 30, 4);

  const coverageDays = avgDaily > 0 ? roundQty(current / avgDaily, 1) : null;
  const desiredByConsumption = avgDaily > 0 ? roundQty(avgDaily * targetDays, 4) : 0;
  const targetStock = Math.max(min, desiredByConsumption);
  const rawSuggestion = Math.max(0, targetStock - current);
  const suggestedOrderQty = current <= min || (coverageDays !== null && coverageDays < 15)
    ? roundQty(rawSuggestion, 4)
    : 0;

  let riskLevel: ReplenishmentSuggestion["riskLevel"] = "OK";
  if (current <= 0) riskLevel = "OUT_OF_STOCK";
  else if (current <= min || (coverageDays !== null && coverageDays <= 7)) riskLevel = "CRITICAL";
  else if (coverageDays !== null && coverageDays <= 15) riskLevel = "LOW";

  return {
    avgDailyConsumption: avgDaily,
    coverageDays,
    suggestedOrderQty,
    needsReorder: suggestedOrderQty > 0 || riskLevel !== "OK",
    riskLevel,
  };
}
