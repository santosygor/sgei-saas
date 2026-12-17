import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { PERMISSIONS } from "@sgei/shared";
import { env } from "../src/config/env";

// Mock estruturado do Prisma Client para validar endpoints Express, RBAC, isolamento multiempresa, FEFO e aprovações sem exigir Postgres ativo
const mockState = {
  companies: new Map<string, any>(),
  users: new Map<string, any>(),
  resetTokens: new Map<string, any>(),
  sessions: new Map<string, any>(),
  categories: new Map<string, any>(),
  suppliers: new Map<string, any>(),
  products: new Map<string, any>(),
  unitConversions: new Map<string, any>(),
  medications: new Map<string, any>(),
  beverages: new Map<string, any>(),
  batches: new Map<string, any>(),
  rules: new Map<string, any>(),
  movements: new Map<string, any>(),
  approvals: new Map<string, any>(),
};

vi.mock("../src/config/prisma", () => {
  const prismaMock: any = {
    company: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.code) {
          return Array.from(mockState.companies.values()).find((c) => c.code === where.code) ?? null;
        }
        return mockState.companies.get(where.id) ?? null;
      }),
    },
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.companyId_email) {
          return (
            Array.from(mockState.users.values()).find(
              (u) =>
                u.companyId === where.companyId_email.companyId &&
                u.email === where.companyId_email.email
            ) ?? null
          );
        }
        return mockState.users.get(where.id) ?? null;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const u = mockState.users.get(where.id);
        if (u) Object.assign(u, data);
        return u;
      }),
    },
    passwordResetToken: {
      updateMany: vi.fn(async ({ where, data }: any) => {
        for (const t of mockState.resetTokens.values()) {
          if (t.userId === where.userId && t.usedAt === null) {
            Object.assign(t, data);
          }
        }
        return { count: 1 };
      }),
      create: vi.fn(async ({ data }: any) => {
        const t = { id: `rst-${mockState.resetTokens.size + 1}`, createdAt: new Date(), usedAt: null, ...data };
        mockState.resetTokens.set(t.tokenHash, t);
        return t;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const t = mockState.resetTokens.get(where.tokenHash);
        if (!t) return null;
        return { ...t, user: mockState.users.get(t.userId) };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        for (const t of mockState.resetTokens.values()) {
          if (t.id === where.id) {
            Object.assign(t, data);
            return t;
          }
        }
        return null;
      }),
    },
    session: {
      findUnique: vi.fn(async ({ where }: any) => mockState.sessions.get(where.jti) ?? null),
      create: vi.fn(async ({ data }: any) => {
        const s = { id: `sess-${data.jti}`, revokedAt: null, ...data };
        mockState.sessions.set(s.jti, s);
        return s;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const s = mockState.sessions.get(where.jti);
        if (s) Object.assign(s, data);
        return s;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const s of mockState.sessions.values()) {
          if (s.userId === where.userId && s.revokedAt === null) {
            Object.assign(s, data);
            count += 1;
          }
        }
        return { count };
      }),
    },
    category: {
      findMany: vi.fn(async ({ where }: any) =>
        Array.from(mockState.categories.values()).filter((c) => c.companyId === where.companyId)
      ),
      create: vi.fn(async ({ data }: any) => {
        const c = { id: `cat-${mockState.categories.size + 1}`, ...data };
        mockState.categories.set(c.id, c);
        return c;
      }),
    },
    medicationCatalog: {
      findMany: vi.fn(async ({ where }: any) => {
        const all = Array.from(mockState.medications.values());
        if (where?.id?.in) return all.filter((m) => where.id.in.includes(m.id));
        return all;
      }),
      count: vi.fn(async () => mockState.medications.size),
    },
    medicationSyncLog: {
      findFirst: vi.fn(async () => null),
    },
    beverageCatalog: {
      findMany: vi.fn(async ({ where }: any) => {
        const all = Array.from(mockState.beverages.values());
        if (where?.id?.in) return all.filter((b) => where.id.in.includes(b.id));
        return all;
      }),
      count: vi.fn(async () => mockState.beverages.size),
    },
    product: {
      findMany: vi.fn(async ({ where }: any) =>
        Array.from(mockState.products.values()).filter((p) => p.companyId === where.companyId)
      ),
      create: vi.fn(async ({ data }: any) => {
        const p = { id: `prod-${mockState.products.size + 1}`, createdAt: new Date(), isActive: true, ...data };
        mockState.products.set(p.id, p);
        return p;
      }),
      findFirst: vi.fn(async ({ where, include }: any) => {
        const p = mockState.products.get(where.id);
        if (!p) return null;
        if (where.companyId && p.companyId !== where.companyId) return null;
        if (include?.batches) {
          const batches = Array.from(mockState.batches.values()).filter(
            (b) => b.companyId === p.companyId && b.productId === p.id && b.quantity > 0 && b.status === "ACTIVE"
          );
          return { ...p, batches };
        }
        return p;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const p = mockState.products.get(where.id);
        if (!p || p.companyId !== where.companyId || !p.isActive) return { count: 0 };
        const minGte = where.currentStock?.gte ?? 0;
        if (p.currentStock < minGte) return { count: 0 };
        if (data.currentStock?.decrement) {
          p.currentStock -= data.currentStock.decrement;
        }
        if (data.currentStock?.increment) {
          p.currentStock += data.currentStock.increment;
        }
        return { count: 1 };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = mockState.products.get(where.id);
        if (data.currentStock?.increment) p.currentStock += data.currentStock.increment;
        if (data.costPrice !== undefined) p.costPrice = data.costPrice;
        return p;
      }),
    },
    supplier: {
      findMany: vi.fn(async ({ where }: any) =>
        Array.from(mockState.suppliers.values()).filter((s) => s.companyId === where.companyId)
      ),
      findFirst: vi.fn(async ({ where }: any) => {
        const s = mockState.suppliers.get(where.id);
        return s && s.companyId === where.companyId ? s : null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const s = { id: `sup-${mockState.suppliers.size + 1}`, isActive: true, ...data };
        mockState.suppliers.set(s.id, s);
        return s;
      }),
    },
    productUnitConversion: {
      create: vi.fn(async ({ data }: any) => {
        const u = { id: `uc-${mockState.unitConversions.size + 1}`, isActive: true, ...data };
        mockState.unitConversions.set(u.id, u);
        const prod = mockState.products.get(data.productId);
        if (prod) {
          prod.unitConversions = [...(prod.unitConversions ?? []), u];
        }
        return u;
      }),
    },
    batch: {
      findMany: vi.fn(async ({ where }: any) => {
        return Array.from(mockState.batches.values()).filter(
          (b) =>
            b.companyId === where.companyId &&
            b.productId === where.productId &&
            b.quantity > 0 &&
            b.status === "ACTIVE"
        );
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        const b = mockState.batches.get(where.id);
        if (!b || b.companyId !== where.companyId || b.productId !== where.productId) return null;
        return b;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return mockState.batches.get(where.id) ?? null;
        const key = where.companyId_productId_batchNumber;
        if (key) {
          return (
            Array.from(mockState.batches.values()).find(
              (b) =>
                b.companyId === key.companyId &&
                b.productId === key.productId &&
                b.batchNumber === key.batchNumber
            ) ?? null
          );
        }
        return null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const b = { id: `batch-${mockState.batches.size + 1}`, createdAt: new Date(), ...data };
        mockState.batches.set(b.id, b);
        return b;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const b = mockState.batches.get(where.id);
        if (data.quantity?.increment) b.quantity += data.quantity.increment;
        if (data.status) b.status = data.status;
        return b;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const b = mockState.batches.get(where.id);
        if (!b || b.quantity < (where.quantity?.gte ?? 0)) return { count: 0 };
        if (data.quantity?.decrement) b.quantity -= data.quantity.decrement;
        return { count: 1 };
      }),
    },
    movementRuleConfig: {
      findUnique: vi.fn(async ({ where }: any) => {
        const k = `${where.companyId_movementType.companyId}:${where.companyId_movementType.movementType}`;
        return mockState.rules.get(k) ?? null;
      }),
    },
    stockMovement: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          Array.from(mockState.movements.values()).find(
            (m) => m.companyId === where.companyId && m.externalRef === where.externalRef
          ) ?? null
        );
      }),
      create: vi.fn(async ({ data }: any) => {
        const m = { id: `mov-${mockState.movements.size + 1}`, createdAt: new Date(), ...data };
        mockState.movements.set(m.id, m);
        return m;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const m = mockState.movements.get(where.id);
        Object.assign(m, data);
        return m;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const m = mockState.movements.get(where.id);
        if (!m) return null;
        return {
          ...m,
          product: mockState.products.get(m.productId),
          supplier: null,
          batch: m.batchId ? mockState.batches.get(m.batchId) : null,
          allocations: [],
          requestedBy: { id: m.requestedById, name: "Usuário Teste" },
          confirmedBy: m.confirmedById ? { id: m.confirmedById, name: "Usuário Teste" } : null,
          approvalRequest: null,
        };
      }),
    },
    stockMovementAllocation: {
      create: vi.fn(async ({ data }: any) => data),
    },
    approvalRequest: {
      create: vi.fn(async ({ data }: any) => {
        const a = { id: `apr-${mockState.approvals.size + 1}`, createdAt: new Date(), ...data };
        mockState.approvals.set(a.id, a);
        return a;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        const a = mockState.approvals.get(where.id);
        if (!a || a.companyId !== where.companyId) return null;
        return {
          ...a,
          movement: a.movementId ? mockState.movements.get(a.movementId) : null,
          inventorySession: null,
        };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const a = mockState.approvals.get(where.id);
        Object.assign(a, data);
        return a;
      }),
    },
    $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
  };

  return { prisma: prismaMock };
});

import { createApp } from "../src/app";

function registerSession(params: {
  userId: string;
  companyId: string;
  jti: string;
  permissions: string[];
  mustChangePassword?: boolean;
}) {
  mockState.sessions.set(params.jti, {
    id: `sess-${params.jti}`,
    jti: params.jti,
    userId: params.userId,
    companyId: params.companyId,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 3600_000),
    user: {
      id: params.userId,
      companyId: params.companyId,
      roleId: "role-1",
      name: "Usuário Teste",
      email: "user@test.com",
      status: "ACTIVE",
      mustChangePassword: params.mustChangePassword ?? false,
      company: {
        id: params.companyId,
        code: params.companyId,
        name: "Empresa",
        segment: "PHARMACY",
        isActive: true,
      },
      role: {
        id: "role-1",
        name: "Operacional",
        permissions: params.permissions.map((p) => ({ permissionCode: p })),
      },
      permissionOverrides: [],
    },
  });

  return jwt.sign({ sub: params.userId, companyId: params.companyId, jti: params.jti }, env.JWT_SECRET);
}

describe("SGEI API - Regras de Segurança, Multiempresa, Estoque, FEFO e Aprovações", () => {
  const app = createApp();
  const prodId = "11111111-1111-4111-8111-111111111111";
  const prodBId = "22222222-2222-4222-8222-222222222222";
  const expiredBatchId = "33333333-3333-4333-8333-333333333333";
  const validBatchId = "44444444-4444-4444-8444-444444444444";

  beforeEach(() => {
    mockState.companies.clear();
    mockState.users.clear();
    mockState.resetTokens.clear();
    mockState.sessions.clear();
    mockState.categories.clear();
    mockState.suppliers.clear();
    mockState.products.clear();
    mockState.unitConversions.clear();
    mockState.medications.clear();
    mockState.beverages.clear();
    mockState.batches.clear();
    mockState.rules.clear();
    mockState.movements.clear();
    mockState.approvals.clear();

    mockState.products.set(prodId, {
      id: prodId,
      companyId: "comp-a",
      sku: "MED-01",
      name: "Dipirona",
      mainUnit: "COMP",
      currentStock: 30,
      minStock: 5,
      costPrice: 1,
      requiresBatch: true,
      requiresExpiry: true,
      isActive: true,
      unitConversions: [{ unitCode: "CX10", unitName: "Caixa 10", factorToMain: 10, isActive: true }],
      batches: [],
      category: null,
    });

    mockState.products.set(prodBId, {
      id: prodBId,
      companyId: "comp-b",
      sku: "MED-99",
      name: "Produto Empresa B",
      mainUnit: "UN",
      currentStock: 50,
      minStock: 5,
      costPrice: 10,
      requiresBatch: false,
      requiresExpiry: false,
      isActive: true,
      unitConversions: [],
      batches: [],
      category: null,
    });

    mockState.batches.set(expiredBatchId, {
      id: expiredBatchId,
      companyId: "comp-a",
      productId: prodId,
      batchNumber: "LOTE-VENC",
      expiryDate: new Date("2020-01-01T00:00:00Z"),
      quantity: 10,
      status: "ACTIVE",
      createdAt: new Date("2020-01-01"),
    });

    mockState.batches.set(validBatchId, {
      id: validBatchId,
      companyId: "comp-a",
      productId: prodId,
      batchNumber: "LOTE-OK",
      expiryDate: new Date("2030-01-01T00:00:00Z"),
      quantity: 20,
      status: "ACTIVE",
      createdAt: new Date("2026-01-01"),
    });
  });

  it("bloqueia acesso a rotas operacionais no primeiro acesso antes da troca de senha (RF005)", async () => {
    const token = registerSession({
      userId: "u1",
      companyId: "comp-a",
      jti: "jti-1",
      permissions: [PERMISSIONS.PRODUCTS_VIEW],
      mustChangePassword: true,
    });

    const res = await request(app)
      .get(`/api/v1/products/${prodId}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");
  });

  it("garante isolamento multiempresa impedindo acesso a produto de outra empresa (RNF001)", async () => {
    const tokenA = registerSession({
      userId: "u1",
      companyId: "comp-a",
      jti: "jti-a",
      permissions: [PERMISSIONS.PRODUCTS_VIEW],
    });

    const res = await request(app)
      .get(`/api/v1/products/${prodBId}`)
      .set("Authorization", `Bearer ${tokenA}`);

    expect(res.status).toBe(404);
  });

  it("valida permissões no backend retornando 403 quando usuário não tem permissão (RNF003)", async () => {
    const token = registerSession({
      userId: "u1",
      companyId: "comp-a",
      jti: "jti-perm",
      permissions: [PERMISSIONS.PRODUCTS_VIEW],
    });

    const res = await request(app)
      .post("/api/v1/movements")
      .set("Authorization", `Bearer ${token}`)
      .send({
        productId: prodId,
        type: "OUTBOUND",
        quantity: 1,
        unitCode: "COMP",
      });

    expect(res.status).toBe(403);
  });

  it("converte unidade alternativa na entrada e preserva fator de conversão (RF024, RF025)", async () => {
    const token = registerSession({
      userId: "u1",
      companyId: "comp-a",
      jti: "jti-in",
      permissions: [PERMISSIONS.STOCK_INBOUND],
    });

    const res = await request(app)
      .post("/api/v1/movements")
      .set("Authorization", `Bearer ${token}`)
      .send({
        productId: prodId,
        type: "INBOUND",
        quantity: 2,
        unitCode: "CX10",
        batchNumber: "LOTE-NOVO",
        expiryDate: "2028-12-31",
      });

    expect(res.status).toBe(201);
    expect(res.body.movement.quantityMain).toBe(20);
    expect(res.body.movement.conversionFactorUsed).toBe(10);
    expect(mockState.products.get(prodId).currentStock).toBe(50);
  });

  it("bloqueia saída comercial de lote vencido e saída superior ao saldo disponível (RF036, RF044)", async () => {
    const token = registerSession({
      userId: "u1",
      companyId: "comp-a",
      jti: "jti-out",
      permissions: [PERMISSIONS.STOCK_OUTBOUND, PERMISSIONS.BATCHES_MANUAL_SELECT],
    });

    // Tentativa manual em lote vencido
    const expiredRes = await request(app)
      .post("/api/v1/movements")
      .set("Authorization", `Bearer ${token}`)
      .send({
        productId: prodId,
        type: "OUTBOUND",
        quantity: 2,
        unitCode: "COMP",
        manualBatchSelection: true,
        batchId: expiredBatchId,
        manualBatchReason: "Tentativa de uso manual",
      });

    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.error.code).toBe("BATCH_EXPIRED_BLOCKED");

    // Tentativa acima do saldo válido (só há 20 válidos no LOTE-OK, 10 estão vencidos)
    const insufficientRes = await request(app)
      .post("/api/v1/movements")
      .set("Authorization", `Bearer ${token}`)
      .send({
        productId: prodId,
        type: "OUTBOUND",
        quantity: 25,
        unitCode: "COMP",
      });

    expect(insufficientRes.status).toBe(409);
  });

  it("bloqueia autoaprovação em fluxo hierárquico e permite aprovação por outro supervisor (RF051, RN007)", async () => {
    mockState.rules.set("comp-a:ADJUSTMENT_OUT", {
      companyId: "comp-a",
      movementType: "ADJUSTMENT_OUT",
      approvalMode: "HIERARCHICAL_APPROVAL",
      quantityThreshold: null,
      alertThreshold: null,
      requireReason: true,
    });

    const tokenRequester = registerSession({
      userId: "req-1",
      companyId: "comp-a",
      jti: "jti-req",
      permissions: [PERMISSIONS.STOCK_ADJUST, PERMISSIONS.APPROVALS_DECIDE],
    });

    const tokenSupervisor = registerSession({
      userId: "sup-2",
      companyId: "comp-a",
      jti: "jti-sup",
      permissions: [PERMISSIONS.APPROVALS_DECIDE],
    });

    const createRes = await request(app)
      .post("/api/v1/movements")
      .set("Authorization", `Bearer ${tokenRequester}`)
      .send({
        productId: prodId,
        type: "ADJUSTMENT_OUT",
        quantity: 5,
        unitCode: "COMP",
        batchId: validBatchId,
        reason: "Avaria identificada na prateleira",
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.movement.status).toBe("PENDING_APPROVAL");
    const approvalId = Array.from(mockState.approvals.values())[0].id;

    // Tentativa de autoaprovação pelo solicitante deve ser bloqueada
    const selfApproveRes = await request(app)
      .post(`/api/v1/approvals/${approvalId}/decide`)
      .set("Authorization", `Bearer ${tokenRequester}`)
      .send({ decision: "APPROVED" });

    expect(selfApproveRes.status).toBe(403);
    expect(selfApproveRes.body.error.code).toBe("SELF_APPROVAL_BLOCKED");

    // Supervisor diferente aprova com sucesso e deduz estoque
    const approveRes = await request(app)
      .post(`/api/v1/approvals/${approvalId}/decide`)
      .set("Authorization", `Bearer ${tokenSupervisor}`)
      .send({ decision: "APPROVED", reason: "Conferido e autorizado" });

    expect(approveRes.status).toBe(200);
    expect(mockState.products.get(prodId).currentStock).toBe(25);
    expect(mockState.batches.get(validBatchId).quantity).toBe(15);
  });

  it("executa preview FEFO e lançamento em lote multi-itens atomicamente", async () => {
    const token = registerSession({
      userId: "u1",
      companyId: "comp-a",
      jti: "jti-batch",
      permissions: [PERMISSIONS.STOCK_VIEW, PERMISSIONS.STOCK_INBOUND, PERMISSIONS.STOCK_OUTBOUND],
    });

    const previewRes = await request(app)
      .post("/api/v1/movements/preview-fefo")
      .set("Authorization", `Bearer ${token}`)
      .send({ productId: prodId, quantity: 1, unitCode: "CX10" });

    expect(previewRes.status).toBe(200);
    expect(previewRes.body.preview.quantityMain).toBe(10);
    expect(previewRes.body.preview.allocations[0].batchNumber).toBe("LOTE-OK");

    const batchRes = await request(app)
      .post("/api/v1/movements/batch")
      .set("Authorization", `Bearer ${token}`)
      .send({
        items: [
          {
            productId: prodId,
            type: "INBOUND",
            quantity: 1,
            unitCode: "CX10",
            batchNumber: "LOTE-OK",
            expiryDate: "2030-01-01",
          },
          {
            productId: prodId,
            type: "OUTBOUND",
            quantity: 5,
            unitCode: "COMP",
          },
        ],
      });

    expect(batchRes.status).toBe(201);
    expect(batchRes.body.movements).toHaveLength(2);
    expect(mockState.products.get(prodId).currentStock).toBe(35);
  });

  it("autentica via cookie HttpOnly e executa recuperação de senha com revogação de sessões e rate limit", async () => {
    const passHash = await bcrypt.hash("SenhaAntiga123", 10);
    mockState.companies.set("comp-a", {
      id: "comp-a",
      code: "farmacia-saude",
      name: "Farmácia Saúde",
      isActive: true,
    });
    mockState.users.set("u-auth", {
      id: "u-auth",
      companyId: "comp-a",
      roleId: "role-1",
      name: "Operador Auth",
      email: "auth@saude.com",
      passwordHash: passHash,
      status: "ACTIVE",
      mustChangePassword: false,
      role: { id: "role-1", name: "Operacional", permissions: [{ permissionCode: PERMISSIONS.PRODUCTS_VIEW }] },
      permissionOverrides: [],
    });

    // 1. Login emite cookie HttpOnly e não retorna token exposto para localStorage
    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ companyCode: "farmacia-saude", email: "auth@saude.com", password: "SenhaAntiga123" });

    expect(loginRes.status).toBe(200);
    const setCookieHeader = loginRes.headers["set-cookie"] as unknown as string[];
    expect(setCookieHeader?.[0]).toContain("sgei_session=");
    expect(setCookieHeader?.[0]).toContain("HttpOnly");
    expect(setCookieHeader?.[0]).toContain("SameSite=Lax");

    // Prepara sessão completa no mock para o middleware /me ler via cookie
    const createdSess = Array.from(mockState.sessions.values())[0];
    createdSess.user = {
      ...mockState.users.get("u-auth"),
      company: mockState.companies.get("comp-a"),
    };

    const meRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Cookie", setCookieHeader);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe("auth@saude.com");

    // Valida emissão SameSite=None; Secure para cenário cross-domain configurável via .env
    const prevSameSite = env.COOKIE_SAME_SITE;
    const prevSecure = env.COOKIE_SECURE;
    env.COOKIE_SAME_SITE = "none";
    env.COOKIE_SECURE = true;
    const crossLoginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ companyCode: "farmacia-saude", email: "auth@saude.com", password: "SenhaAntiga123" });
    env.COOKIE_SAME_SITE = prevSameSite;
    env.COOKIE_SECURE = prevSecure;
    const crossCookie = (crossLoginRes.headers["set-cookie"] as unknown as string[])?.[0] ?? "";
    expect(crossCookie).toContain("SameSite=None");
    expect(crossCookie).toContain("Secure");

    // 2. Recuperação de senha
    const prevNodeEnv = env.NODE_ENV;
    env.NODE_ENV = "development";
    const forgotRes = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ companyCode: "farmacia-saude", email: "auth@saude.com" });
    env.NODE_ENV = prevNodeEnv;

    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.devResetUrl).toContain("token=");
    const resetToken = new URL(forgotRes.body.devResetUrl).searchParams.get("token");

    const resetRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .send({ token: resetToken, newPassword: "NovaSenhaSegura123" });
    expect(resetRes.status).toBe(200);

    // Sessão antiga deve estar revogada e token não pode ser reutilizado
    expect(createdSess.revokedAt).not.toBeNull();
    const reuseRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .send({ token: resetToken, newPassword: "OutraSenha123" });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.error.code).toBe("INVALID_RESET_TOKEN");

    // 3. Rate limit após exceder tentativas de login
    let rateLimited = false;
    for (let i = 0; i < 16; i += 1) {
      const attempt = await request(app)
        .post("/api/v1/auth/login")
        .send({ companyCode: "farmacia-saude", email: "auth@saude.com", password: "errada" });
      if (attempt.status === 429) {
        rateLimited = true;
        expect(attempt.body.error.code).toBe("RATE_LIMITED");
        break;
      }
    }
    expect(rateLimited).toBe(true);
  });

  it("importa produtos via CSV criando categorias, lotes e movimento inicial com checagem de RBAC", async () => {
    const tokenSemInbound = registerSession({
      userId: "u-cat",
      companyId: "comp-a",
      jti: "jti-imp-1",
      permissions: [PERMISSIONS.PRODUCTS_MANAGE],
    });

    const forbiddenRes = await request(app)
      .post("/api/v1/products/import")
      .set("Authorization", `Bearer ${tokenSemInbound}`)
      .send({
        onConflict: "SKIP",
        items: [
          {
            sku: "NEW-01",
            name: "Produto Com Saldo",
            mainUnit: "UN",
            initialStock: 10,
          },
        ],
      });

    expect(forbiddenRes.status).toBe(403);

    const tokenFull = registerSession({
      userId: "u-imp",
      companyId: "comp-a",
      jti: "jti-imp-2",
      permissions: [PERMISSIONS.PRODUCTS_MANAGE, PERMISSIONS.STOCK_INBOUND],
    });

    const importRes = await request(app)
      .post("/api/v1/products/import")
      .set("Authorization", `Bearer ${tokenFull}`)
      .send({
        onConflict: "SKIP",
        items: [
          {
            sku: "MED-01", // já existe no beforeEach -> deve pular
            name: "Duplicado",
            mainUnit: "COMP",
            initialStock: 0,
          },
          {
            sku: "NEW-02",
            barcode: "7895556667778",
            name: "Vitamina C 1g",
            category: "Vitaminas",
            mainUnit: "CX",
            minStock: 5,
            costPrice: 12.5,
            requiresBatch: true,
            requiresExpiry: true,
            initialStock: 20,
            batchNumber: "LOTE-VIT-1",
            expiryDate: "2028-05-10",
          },
        ],
      });

    expect(importRes.status).toBe(201);
    expect(importRes.body.summary).toEqual({
      created: 1,
      updated: 0,
      skipped: 1,
      movementsCreated: 1,
    });
    expect(mockState.categories.size).toBe(1);
    expect(mockState.movements.size).toBe(1);
    expect(mockState.batches.size).toBe(3);
  });

  it("importa medicamentos da base ANVISA/CMED para o estoque da farmácia com lote e validade obrigatórios", async () => {
    const medId = "55555555-5555-4555-8555-555555555555";
    mockState.medications.set(medId, {
      id: medId,
      ggremCode: "538912020009303",
      registroAnvisa: "1705600230032",
      ean1: "7891106000956",
      ean2: null,
      ean3: null,
      substance: "CLOTRIMAZOL",
      laboratory: "BAYER S.A.",
      productName: "BAYCUTEN N",
      presentation: "10 MG/G CREM DERM 40 G",
      therapeuticClass: "D7B2 - CORTICOESTERÓIDES",
      productType: "Novo",
      pf18: 33.46,
      pmc18: 46.26,
      tarja: "Tarja Vermelha",
      hospitalRestriction: false,
    });

    const token = registerSession({
      userId: "u-med",
      companyId: "comp-a",
      jti: "jti-med-1",
      permissions: [PERMISSIONS.PRODUCTS_MANAGE],
    });

    const res = await request(app)
      .post("/api/v1/medications/import-to-stock")
      .set("Authorization", `Bearer ${token}`)
      .send({
        medicationIds: [medId],
        mainUnit: "CX",
        minStock: 8,
      });

    expect(res.status).toBe(201);
    expect(res.body.summary).toEqual({ imported: 1, skipped: 0 });
    const createdProd = Array.from(mockState.products.values()).find(
      (p) => p.sku === "ANVISA-538912020009303"
    );
    expect(createdProd).toBeDefined();
    expect(createdProd.barcode).toBe("7891106000956");
    expect(createdProd.requiresBatch).toBe(true);
    expect(createdProd.requiresExpiry).toBe(true);
    expect(createdProd.costPrice).toBe(33.46);
  });

  it("importa bebidas do catálogo Open Food Facts para o estoque da distribuidora", async () => {
    const bevId = "66666666-6666-4666-8666-666666666666";
    mockState.beverages.set(bevId, {
      id: bevId,
      barcode: "7891149010509",
      productName: "Brahma Chopp",
      brand: "Brahma",
      quantityText: "350ml",
      category: "Cervejas",
      source: "OPEN_FOOD_FACTS",
    });

    const token = registerSession({
      userId: "u-bev",
      companyId: "comp-a",
      jti: "jti-bev-1",
      permissions: [PERMISSIONS.PRODUCTS_MANAGE],
    });

    const res = await request(app)
      .post("/api/v1/beverages/import-to-stock")
      .set("Authorization", `Bearer ${token}`)
      .send({
        beverageIds: [bevId],
        mainUnit: "UN",
        minStock: 24,
      });

    expect(res.status).toBe(201);
    expect(res.body.summary).toEqual({ imported: 1, skipped: 0 });
    const createdProd = Array.from(mockState.products.values()).find(
      (p) => p.sku === "BEB-7891149010509"
    );
    expect(createdProd).toBeDefined();
    expect(createdProd.barcode).toBe("7891149010509");
    expect(createdProd.requiresBatch).toBe(true);
  });

  it("faz preview e importa NF-e XML criando fornecedor, conversão de unidade, lote e bloqueando reimportação", async () => {
    const token = registerSession({
      userId: "u-nfe",
      companyId: "comp-a",
      jti: "jti-nfe-1",
      permissions: [PERMISSIONS.STOCK_INBOUND, PERMISSIONS.PRODUCTS_MANAGE],
    });

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc><NFe><infNFe Id="NFe35261299988877000166550010000007771000000777" versao="4.00">
  <ide><nNF>777</nNF><serie>1</serie></ide>
  <emit><CNPJ>99988877000166</CNPJ><xNome>Fornecedor XML Teste</xNome></emit>
  <det nItem="1"><prod>
    <cProd>MED-01</cProd><cEAN>7890000000011</cEAN><xProd>Dipirona Caixa</xProd>
    <uCom>CX10</uCom><qCom>2</qCom><vUnCom>10.00</vUnCom><vProd>20.00</vProd>
    <rastro><nLote>LOTE-XML-1</nLote><qLote>2</qLote><dVal>2029-05-01</dVal></rastro>
  </prod></det>
</infNFe></NFe></nfeProc>`;

    const previewRes = await request(app)
      .post("/api/v1/nfe/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({ xmlContent: xml });

    expect(previewRes.status).toBe(200);
    expect(previewRes.body.alreadyImported).toBe(false);
    expect(previewRes.body.items[0].matchedProduct.id).toBe(prodId);
    expect(previewRes.body.items[0].suggestedConversionFactor).toBe(10);

    const importPayload = {
      accessKey: previewRes.body.invoice.accessKey,
      nfeNumber: previewRes.body.invoice.number,
      nfeSeries: previewRes.body.invoice.series,
      supplier: {
        name: previewRes.body.supplier.name,
        document: previewRes.body.supplier.document,
      },
      items: [
        {
          action: "LINK_EXISTING",
          productId: prodId,
          xmlUnit: "CX10",
          conversionFactor: 10,
          quantity: 2,
          unitCostXml: 10,
          batches: [{ batchNumber: "LOTE-XML-1", expiryDate: "2029-05-01", quantity: 2 }],
        },
      ],
    };

    const importRes = await request(app)
      .post("/api/v1/nfe/import")
      .set("Authorization", `Bearer ${token}`)
      .send(importPayload);

    expect(importRes.status).toBe(201);
    expect(importRes.body.summary.movementsCreated).toBe(1);
    expect(mockState.suppliers.size).toBe(1);
    // Estoque inicial 30 + 2 CX10 (20 COMP) = 50
    expect(mockState.products.get(prodId).currentStock).toBe(50);

    // Reimportação da mesma chave deve ser bloqueada
    const dupRes = await request(app)
      .post("/api/v1/nfe/import")
      .set("Authorization", `Bearer ${token}`)
      .send(importPayload);

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe("NFE_ALREADY_IMPORTED");
  });
});
