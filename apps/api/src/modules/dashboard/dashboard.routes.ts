import { Router } from "express";
import { PERMISSIONS, isBatchExpired, roundQty } from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requireAnyPermission } from "../../middleware/auth";
import { asyncHandler } from "../../utils/http";

export const dashboardRouter = Router();

dashboardRouter.use(authenticate());

dashboardRouter.get(
  "/",
  requireAnyPermission(PERMISSIONS.DASHBOARD_OPERATIONAL, PERMISSIONS.DASHBOARD_MANAGERIAL),
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const companyId = auth.companyId;
    const canManagerial = auth.permissions.includes(PERMISSIONS.DASHBOARD_MANAGERIAL);
    const canApprove =
      auth.permissions.includes(PERMISSIONS.APPROVALS_VIEW) ||
      auth.permissions.includes(PERMISSIONS.APPROVALS_DECIDE);

    const settings = await prisma.companySettings.findUnique({ where: { companyId } });
    const alertDays = settings?.expiryAlertDays ?? 30;
    const now = new Date();
    const soonDate = new Date(now.getTime() + alertDays * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [products, batches, recentMovements, activeInventories, pendingApprovals] =
      await Promise.all([
        prisma.product.findMany({
          where: { companyId, isActive: true },
          select: {
            id: true,
            sku: true,
            name: true,
            mainUnit: true,
            minStock: true,
            currentStock: true,
            costPrice: true,
          },
        }),
        prisma.batch.findMany({
          where: { companyId, quantity: { gt: 0 } },
          include: { product: { select: { id: true, name: true, sku: true, mainUnit: true } } },
          orderBy: { expiryDate: "asc" },
        }),
        prisma.stockMovement.findMany({
          where: { companyId, createdAt: { gte: thirtyDaysAgo } },
          orderBy: { createdAt: "desc" },
          take: 25,
          include: {
            product: { select: { name: true, sku: true, mainUnit: true } },
            requestedBy: { select: { name: true } },
          },
        }),
        prisma.inventorySession.findMany({
          where: {
            companyId,
            status: { in: ["OPEN", "COUNTING", "ANALYSIS", "PENDING_APPROVAL"] },
          },
          orderBy: { createdAt: "desc" },
          include: { items: { select: { status: true } } },
        }),
        canApprove
          ? prisma.approvalRequest.findMany({
              where: { companyId, status: "PENDING" },
              orderBy: { createdAt: "desc" },
              take: 15,
              include: {
                requester: { select: { id: true, name: true } },
                movement: {
                  select: {
                    id: true,
                    type: true,
                    quantityMain: true,
                    product: { select: { name: true, mainUnit: true } },
                  },
                },
                inventorySession: { select: { id: true, code: true, title: true } },
              },
            })
          : Promise.resolve([]),
      ]);

    const lowStockProducts = products
      .filter((p) => Number(p.currentStock) > 0 && Number(p.currentStock) <= Number(p.minStock))
      .map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        mainUnit: p.mainUnit,
        currentStock: Number(p.currentStock),
        minStock: Number(p.minStock),
      }));

    const outOfStockProducts = products
      .filter((p) => Number(p.currentStock) <= 0)
      .map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        mainUnit: p.mainUnit,
      }));

    const expiredBatches = batches
      .filter((b) => isBatchExpired(b.expiryDate, now))
      .map((b) => ({
        id: b.id,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate,
        quantity: Number(b.quantity),
        product: b.product,
      }));

    const expiringSoonBatches = batches
      .filter(
        (b) =>
          !isBatchExpired(b.expiryDate, now) &&
          b.expiryDate !== null &&
          b.expiryDate.getTime() <= soonDate.getTime()
      )
      .map((b) => ({
        id: b.id,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate,
        quantity: Number(b.quantity),
        product: b.product,
      }));

    const totalStockValue = canManagerial
      ? roundQty(
          products.reduce(
            (sum, p) => sum + Number(p.currentStock) * Number(p.costPrice),
            0
          ),
          2
        )
      : null;

    const movementSummary30d = canManagerial
      ? await prisma.stockMovement.groupBy({
          by: ["type"],
          where: {
            companyId,
            status: "CONFIRMED",
            confirmedAt: { gte: thirtyDaysAgo },
          },
          _count: { id: true },
          _sum: { quantityMain: true },
        })
      : [];

    res.json({
      operational: {
        totalActiveProducts: products.length,
        lowStockCount: lowStockProducts.length,
        outOfStockCount: outOfStockProducts.length,
        expiredBatchesCount: expiredBatches.length,
        expiringSoonCount: expiringSoonBatches.length,
        lowStockProducts: lowStockProducts.slice(0, 10),
        outOfStockProducts: outOfStockProducts.slice(0, 10),
        expiredBatches: expiredBatches.slice(0, 10),
        expiringSoonBatches: expiringSoonBatches.slice(0, 10),
        recentMovements: recentMovements.map((m) => ({
          id: m.id,
          type: m.type,
          status: m.status,
          quantityMain: Number(m.quantityMain),
          createdAt: m.createdAt,
          product: m.product,
          requestedBy: m.requestedBy,
        })),
      },
      managerial: canManagerial
        ? {
            totalStockValue,
            movementSummary30d: movementSummary30d.map((g) => ({
              type: g.type,
              count: g._count.id,
              totalQuantity: Number(g._sum.quantityMain ?? 0),
            })),
          }
        : null,
      pendingApprovals: pendingApprovals.map((a) => ({
        ...a,
        movement: a.movement
          ? { ...a.movement, quantityMain: Number(a.movement.quantityMain) }
          : null,
      })),
      activeInventories: activeInventories.map((inv) => ({
        id: inv.id,
        code: inv.code,
        title: inv.title,
        status: inv.status,
        startedAt: inv.startedAt,
        totalItems: inv.items.length,
        pendingItems: inv.items.filter((i) => i.status === "PENDING").length,
        divergenceItems: inv.items.filter(
          (i) => i.status === "RECOUNT_REQUIRED" || i.status === "THIRD_COUNT_REQUIRED" || i.status === "PENDING_ANALYSIS"
        ).length,
      })),
      alertDays,
    });
  })
);
