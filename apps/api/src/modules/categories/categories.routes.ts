import { Router } from "express";
import { PERMISSIONS, categorySchema } from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requireAnyPermission, requirePermission } from "../../middleware/auth";
import { assertFound } from "../../utils/errors";
import { asyncHandler, getParam, validateBody } from "../../utils/http";

export const categoriesRouter = Router();

categoriesRouter.use(authenticate());

categoriesRouter.get(
  "/",
  requireAnyPermission(PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.CATEGORIES_MANAGE),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const categories = await prisma.category.findMany({
      where: { companyId },
      orderBy: { name: "asc" },
      include: { _count: { select: { products: true } } },
    });
    res.json({ categories });
  })
);

categoriesRouter.post(
  "/",
  requirePermission(PERMISSIONS.CATEGORIES_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(categorySchema, req.body);
    const companyId = req.auth!.companyId;

    const category = await prisma.category.create({
      data: {
        companyId,
        name: data.name,
        description: data.description ?? null,
      },
    });
    res.status(201).json({ category });
  })
);

categoriesRouter.put(
  "/:id",
  requirePermission(PERMISSIONS.CATEGORIES_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(categorySchema, req.body);
    const companyId = req.auth!.companyId;
    const id = getParam(req.params.id);

    const existing = await prisma.category.findFirst({ where: { id, companyId } });
    assertFound(existing, "Categoria não encontrada");

    const category = await prisma.category.update({
      where: { id },
      data: {
        name: data.name,
        description: data.description ?? null,
      },
    });
    res.json({ category });
  })
);
