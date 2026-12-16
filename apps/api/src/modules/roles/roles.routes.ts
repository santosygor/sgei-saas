import { Router } from "express";
import { ALL_PERMISSIONS, PERMISSIONS, PERMISSION_CATALOG, roleSchema } from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requirePermission } from "../../middleware/auth";
import { AppError, assertFound } from "../../utils/errors";
import { asyncHandler, getParam, validateBody } from "../../utils/http";

export const rolesRouter = Router();

rolesRouter.use(authenticate());

rolesRouter.get(
  "/catalog",
  asyncHandler(async (_req, res) => {
    res.json({ catalog: PERMISSION_CATALOG });
  })
);

rolesRouter.get(
  "/",
  requirePermission(PERMISSIONS.ROLES_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const roles = await prisma.role.findMany({
      where: { companyId },
      orderBy: { name: "asc" },
      include: {
        permissions: { select: { permissionCode: true } },
        _count: { select: { users: true } },
      },
    });

    res.json({
      roles: roles.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        isSystem: r.isSystem,
        isActive: r.isActive,
        usersCount: r._count.users,
        permissions: r.permissions.map((p) => p.permissionCode),
      })),
    });
  })
);

rolesRouter.post(
  "/",
  requirePermission(PERMISSIONS.ROLES_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(roleSchema, req.body);
    const companyId = req.auth!.companyId;

    const validPerms = data.permissions.filter((p) =>
      ALL_PERMISSIONS.includes(p as (typeof ALL_PERMISSIONS)[number])
    );

    const role = await prisma.$transaction(async (tx) => {
      const created = await tx.role.create({
        data: {
          companyId,
          name: data.name,
          description: data.description ?? null,
          permissions: {
            create: validPerms.map((p) => ({ permissionCode: p })),
          },
        },
        include: { permissions: { select: { permissionCode: true } } },
      });

      await tx.permissionAuditLog.create({
        data: {
          companyId,
          actorUserId: req.auth!.userId,
          targetRoleId: created.id,
          action: "ROLE_CREATED",
          details: { name: created.name, permissions: validPerms },
        },
      });

      return created;
    });

    res.status(201).json({
      role: {
        ...role,
        permissions: role.permissions.map((p) => p.permissionCode),
      },
    });
  })
);

rolesRouter.put(
  "/:id",
  requirePermission(PERMISSIONS.ROLES_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(roleSchema, req.body);
    const companyId = req.auth!.companyId;
    const id = getParam(req.params.id);

    const existing = await prisma.role.findFirst({
      where: { id, companyId },
      include: { permissions: true },
    });
    assertFound(existing, "Cargo não encontrado");

    const validPerms = Array.from(
      new Set(
        data.permissions.filter((p) => ALL_PERMISSIONS.includes(p as (typeof ALL_PERMISSIONS)[number]))
      )
    );

    if (existing.isSystem && !validPerms.includes(PERMISSIONS.ROLES_MANAGE)) {
      throw new AppError(
        "O cargo Administrador do sistema deve manter a permissão de gestão de cargos",
        400,
        "SYSTEM_ROLE_PROTECTED"
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await tx.role.update({
        where: { id },
        data: {
          name: existing.isSystem ? existing.name : data.name,
          description: data.description ?? existing.description,
          permissions: {
            create: validPerms.map((p) => ({ permissionCode: p })),
          },
        },
      });

      await tx.permissionAuditLog.create({
        data: {
          companyId,
          actorUserId: req.auth!.userId,
          targetRoleId: id,
          action: "ROLE_PERMISSIONS_UPDATED",
          details: {
            roleName: existing.name,
            previousPermissions: existing.permissions.map((p) => p.permissionCode),
            newPermissions: validPerms,
          },
        },
      });

      return tx.role.findUnique({
        where: { id },
        include: { permissions: { select: { permissionCode: true } } },
      });
    });

    res.json({
      role: {
        ...updated,
        permissions: updated?.permissions.map((p) => p.permissionCode) ?? [],
      },
    });
  })
);

rolesRouter.get(
  "/audit",
  requirePermission(PERMISSIONS.AUDIT_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const logs = await prisma.permissionAuditLog.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        actor: { select: { id: true, name: true, email: true } },
        targetUser: { select: { id: true, name: true, email: true } },
        targetRole: { select: { id: true, name: true } },
      },
    });

    res.json({ logs });
  })
);
