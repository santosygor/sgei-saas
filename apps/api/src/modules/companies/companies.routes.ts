import { Router } from "express";
import { PERMISSIONS, companySettingsSchema, movementRuleSchema } from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requirePermission } from "../../middleware/auth";
import { asyncHandler, validateBody } from "../../utils/http";

export const companiesRouter = Router();

companiesRouter.use(authenticate());

companiesRouter.get(
  "/settings",
  requirePermission(PERMISSIONS.COMPANY_SETTINGS_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const [company, settings, movementRules] = await Promise.all([
      prisma.company.findUnique({
        where: { id: companyId },
        select: { id: true, code: true, name: true, cnpj: true, segment: true, createdAt: true },
      }),
      prisma.companySettings.findUnique({ where: { companyId } }),
      prisma.movementRuleConfig.findMany({
        where: { companyId },
        orderBy: { movementType: "asc" },
      }),
    ]);

    res.json({ company, settings, movementRules });
  })
);

companiesRouter.put(
  "/settings",
  requirePermission(PERMISSIONS.COMPANY_SETTINGS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(companySettingsSchema, req.body);
    const companyId = req.auth!.companyId;
    const { segment, ...settingsData } = data;

    const result = await prisma.$transaction(async (tx) => {
      if (segment) {
        await tx.company.update({
          where: { id: companyId },
          data: { segment },
        });
      }

      const settings = await tx.companySettings.upsert({
        where: { companyId },
        update: settingsData,
        create: { companyId, ...settingsData },
      });

      const company = await tx.company.findUnique({
        where: { id: companyId },
        select: { id: true, code: true, name: true, cnpj: true, segment: true },
      });

      return { settings, company };
    });

    res.json(result);
  })
);

companiesRouter.put(
  "/movement-rules",
  requirePermission(PERMISSIONS.COMPANY_SETTINGS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(movementRuleSchema, req.body);
    const companyId = req.auth!.companyId;

    const rule = await prisma.movementRuleConfig.upsert({
      where: {
        companyId_movementType: {
          companyId,
          movementType: data.movementType,
        },
      },
      update: {
        approvalMode: data.approvalMode,
        quantityThreshold: data.quantityThreshold ?? null,
        alertThreshold: data.alertThreshold ?? null,
        requireReason: data.requireReason,
      },
      create: {
        companyId,
        movementType: data.movementType,
        approvalMode: data.approvalMode,
        quantityThreshold: data.quantityThreshold ?? null,
        alertThreshold: data.alertThreshold ?? null,
        requireReason: data.requireReason,
      },
    });

    res.json({ rule });
  })
);
