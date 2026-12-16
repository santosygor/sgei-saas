import { Router } from "express";
import {
  PERMISSIONS,
  getDaysToExpiry,
  getExpiryBucket,
  isBatchExpired,
  roundQty,
} from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requirePermission } from "../../middleware/auth";
import { asyncHandler } from "../../utils/http";

export const batchesRouter = Router();

batchesRouter.use(authenticate());

batchesRouter.get(
  "/",
  requirePermission(PERMISSIONS.BATCHES_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const productId = typeof req.query.productId === "string" ? req.query.productId : undefined;
    const onlyPositive = req.query.onlyPositive !== "false";
    const filterStatus = typeof req.query.expiryFilter === "string" ? req.query.expiryFilter : undefined;
    const bucketFilter = typeof req.query.bucket === "string" ? req.query.bucket : undefined;

    const settings = await prisma.companySettings.findUnique({ where: { companyId } });
    const alertDays = settings?.expiryAlertDays ?? 30;
    const now = new Date();
    const soonThreshold = new Date(now.getTime() + alertDays * 24 * 60 * 60 * 1000);

    const batches = await prisma.batch.findMany({
      where: {
        companyId,
        ...(productId ? { productId } : {}),
        ...(onlyPositive ? { quantity: { gt: 0 } } : {}),
      },
      orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            barcode: true,
            name: true,
            mainUnit: true,
            costPrice: true,
            requiresBatch: true,
            requiresExpiry: true,
          },
        },
      },
    });

    const bucketSummary = {
      EXPIRED: { count: 0, valueAtRisk: 0 },
      DAYS_0_15: { count: 0, valueAtRisk: 0 },
      DAYS_16_30: { count: 0, valueAtRisk: 0 },
      DAYS_31_60: { count: 0, valueAtRisk: 0 },
      OVER_60: { count: 0, valueAtRisk: 0 },
      NO_EXPIRY: { count: 0, valueAtRisk: 0 },
    };

    const allMapped = batches.map((b) => {
      const qty = Number(b.quantity);
      const costPrice = Number(b.product.costPrice);
      const valueAtRisk = roundQty(qty * costPrice, 2);
      const expired = isBatchExpired(b.expiryDate, now);
      const expiringSoon =
        !expired && b.expiryDate !== null && b.expiryDate.getTime() <= soonThreshold.getTime();
      const expiryState = expired ? "EXPIRED" : expiringSoon ? "EXPIRING_SOON" : "VALID";
      const daysToExpiry = getDaysToExpiry(b.expiryDate, now);
      const expiryBucket = getExpiryBucket(b.expiryDate, now);

      bucketSummary[expiryBucket].count += 1;
      bucketSummary[expiryBucket].valueAtRisk = roundQty(
        bucketSummary[expiryBucket].valueAtRisk + valueAtRisk,
        2
      );

      return {
        ...b,
        quantity: qty,
        valueAtRisk,
        daysToExpiry,
        expiryBucket,
        isExpired: expired,
        isExpiringSoon: expiringSoon,
        expiryState,
        product: {
          ...b.product,
          costPrice,
        },
      };
    });

    const mapped = allMapped.filter((b) => {
      if (filterStatus && b.expiryState !== filterStatus) return false;
      if (bucketFilter && b.expiryBucket !== bucketFilter) return false;
      return true;
    });

    res.json({ batches: mapped, alertDays, bucketSummary });
  })
);
