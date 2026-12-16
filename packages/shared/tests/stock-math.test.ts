import { describe, it, expect } from "vitest";
import {
  resolveEffectivePermissions,
  PERMISSIONS,
  convertToMainUnit,
  allocateBatchesFefo,
  computeExpectedStock,
  evaluateInventoryCount,
  getExpiryBucket,
  computeReplenishmentSuggestion,
} from "../src";

describe("Permissões efetivas (RBAC + Overrides)", () => {
  it("soma GRANT individual e garante precedência absoluta do REVOKE", () => {
    const rolePerms = [PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.STOCK_OUTBOUND, PERMISSIONS.APPROVALS_DECIDE];
    const effective = resolveEffectivePermissions(rolePerms, [
      { permissionCode: PERMISSIONS.BATCHES_DISCARD, effect: "GRANT" },
      { permissionCode: PERMISSIONS.APPROVALS_DECIDE, effect: "REVOKE" },
    ]);

    expect(effective).toContain(PERMISSIONS.PRODUCTS_VIEW);
    expect(effective).toContain(PERMISSIONS.STOCK_OUTBOUND);
    expect(effective).toContain(PERMISSIONS.BATCHES_DISCARD);
    expect(effective).not.toContain(PERMISSIONS.APPROVALS_DECIDE);
  });
});

describe("Conversão de unidades e FEFO", () => {
  it("converte unidades alternativas para a unidade principal com precisão", () => {
    expect(convertToMainUnit(3, 12)).toBe(36);
    expect(convertToMainUnit(2.5, 10)).toBe(25);
  });

  it("prioriza lotes com validade mais próxima e ignora lotes vencidos", () => {
    const ref = new Date("2026-06-15T12:00:00Z");
    const result = allocateBatchesFefo(
      [
        { id: "b-vencido", batchNumber: "L00", expiryDate: "2026-06-10T00:00:00Z", quantity: 50, status: "ACTIVE", createdAt: "2026-01-01" },
        { id: "b-longe", batchNumber: "L02", expiryDate: "2026-12-01T00:00:00Z", quantity: 20, status: "ACTIVE", createdAt: "2026-01-02" },
        { id: "b-perto", batchNumber: "L01", expiryDate: "2026-07-01T00:00:00Z", quantity: 10, status: "ACTIVE", createdAt: "2026-01-03" },
        { id: "b-semval", batchNumber: "L03", expiryDate: null, quantity: 15, status: "ACTIVE", createdAt: "2026-01-04" },
      ],
      18,
      ref
    );

    expect(result.shortBy).toBe(0);
    expect(result.totalAllocated).toBe(18);
    expect(result.allocations).toEqual([
      { batchId: "b-perto", batchNumber: "L01", quantity: 10, expiryDate: new Date("2026-07-01T00:00:00Z") },
      { batchId: "b-longe", batchNumber: "L02", quantity: 8, expiryDate: new Date("2026-12-01T00:00:00Z") },
    ]);
  });

  it("sinaliza saldo insuficiente quando apenas lotes vencidos possuem estoque", () => {
    const ref = new Date("2026-06-15T12:00:00Z");
    const result = allocateBatchesFefo(
      [{ id: "b-vencido", batchNumber: "L00", expiryDate: "2026-06-14T00:00:00Z", quantity: 50, status: "ACTIVE", createdAt: "2026-01-01" }],
      5,
      ref
    );

    expect(result.totalAllocated).toBe(0);
    expect(result.shortBy).toBe(5);
  });
});

describe("Inventário físico e reconstrução temporal", () => {
  it("reconstitui saldo esperado considerando movimentações ocorridas durante a contagem", () => {
    const expected = computeExpectedStock(100, [
      { type: "INBOUND", quantityMain: 20 },
      { type: "OUTBOUND", quantityMain: 35 },
      { type: "DISCARD", quantityMain: 5 },
      { type: "ADJUSTMENT_IN", quantityMain: 2 },
    ]);
    expect(expected).toBe(82);
  });

  it("exige recontagem na 1ª contagem se ultrapassar limite, exige 3ª se 2ª divergir da 1ª, e resolve por maioria na 3ª", () => {
    const r1 = evaluateInventoryCount({
      round: 1,
      countedQuantity: 90,
      expectedQuantity: 100,
      previousCounts: [],
      qtyLimit: 2,
      pctLimit: 2,
      allowThirdCount: true,
    });
    expect(r1.nextStatus).toBe("RECOUNT_REQUIRED");

    const r2 = evaluateInventoryCount({
      round: 2,
      countedQuantity: 92,
      expectedQuantity: 100,
      previousCounts: [{ round: 1, countedQuantity: 90 }],
      qtyLimit: 2,
      pctLimit: 2,
      allowThirdCount: true,
    });
    expect(r2.nextStatus).toBe("THIRD_COUNT_REQUIRED");

    const r3Consenso = evaluateInventoryCount({
      round: 3,
      countedQuantity: 92,
      expectedQuantity: 100,
      previousCounts: [
        { round: 1, countedQuantity: 90 },
        { round: 2, countedQuantity: 92 },
      ],
      qtyLimit: 2,
      pctLimit: 2,
      allowThirdCount: true,
    });
    expect(r3Consenso.nextStatus).toBe("COUNTED_OK");
    expect(r3Consenso.finalQuantity).toBe(92);

    const r3SemConsenso = evaluateInventoryCount({
      round: 3,
      countedQuantity: 95,
      expectedQuantity: 100,
      previousCounts: [
        { round: 1, countedQuantity: 90 },
        { round: 2, countedQuantity: 92 },
      ],
      qtyLimit: 2,
      pctLimit: 2,
      allowThirdCount: true,
    });
    expect(r3SemConsenso.nextStatus).toBe("PENDING_ANALYSIS");
    expect(r3SemConsenso.finalQuantity).toBeNull();
  });
});

describe("Inteligência de Estoque (Consys-inspired)", () => {
  it("classifica faixas de pré-vencidos corretamente", () => {
    const ref = new Date("2026-06-15T12:00:00Z");
    expect(getExpiryBucket("2026-06-14", ref)).toBe("EXPIRED");
    expect(getExpiryBucket("2026-06-25", ref)).toBe("DAYS_0_15");
    expect(getExpiryBucket("2026-07-10", ref)).toBe("DAYS_16_30");
    expect(getExpiryBucket("2026-08-10", ref)).toBe("DAYS_31_60");
    expect(getExpiryBucket("2026-12-30", ref)).toBe("OVER_60");
    expect(getExpiryBucket(null, ref)).toBe("NO_EXPIRY");
  });

  it("calcula cobertura em dias e sugestão de compra por giro de 30 dias", () => {
    const sug = computeReplenishmentSuggestion({
      currentStock: 30,
      minStock: 20,
      totalOutbound30d: 150, // 5/dia -> cobertura de 6 dias
      targetCoverageDays: 30, // alvo = 150 -> sugerir 120
    });

    expect(sug.avgDailyConsumption).toBe(5);
    expect(sug.coverageDays).toBe(6);
    expect(sug.riskLevel).toBe("CRITICAL");
    expect(sug.suggestedOrderQty).toBe(120);
  });
});
