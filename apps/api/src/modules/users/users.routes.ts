import { Router } from "express";
import bcrypt from "bcryptjs";
import {
  ALL_PERMISSIONS,
  PERMISSIONS,
  createUserSchema,
  permissionOverrideSchema,
  resolveEffectivePermissions,
  updateUserSchema,
} from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { authenticate, requirePermission } from "../../middleware/auth";
import { AppError, assertFound } from "../../utils/errors";
import { asyncHandler, getParam, validateBody } from "../../utils/http";

export const usersRouter = Router();

usersRouter.use(authenticate());

usersRouter.get(
  "/",
  requirePermission(PERMISSIONS.USERS_VIEW),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const users = await prisma.user.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        mustChangePassword: true,
        terminatedAt: true,
        createdAt: true,
        role: {
          select: {
            id: true,
            name: true,
            permissions: { select: { permissionCode: true } },
          },
        },
        permissionOverrides: {
          select: {
            id: true,
            permissionCode: true,
            effect: true,
            reason: true,
            createdAt: true,
          },
        },
      },
    });

    const formatted = users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      status: u.status,
      mustChangePassword: u.mustChangePassword,
      terminatedAt: u.terminatedAt,
      createdAt: u.createdAt,
      role: { id: u.role.id, name: u.role.name },
      overrides: u.permissionOverrides,
      effectivePermissions: resolveEffectivePermissions(
        u.role.permissions.map((p) => p.permissionCode),
        u.permissionOverrides.map((o) => ({ permissionCode: o.permissionCode, effect: o.effect }))
      ),
    }));

    res.json({ users: formatted });
  })
);

usersRouter.post(
  "/",
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(createUserSchema, req.body);
    const companyId = req.auth!.companyId;

    const role = await prisma.role.findFirst({
      where: { id: data.roleId, companyId, isActive: true },
    });
    assertFound(role, "Cargo não encontrado nesta empresa");

    const existing = await prisma.user.findUnique({
      where: { companyId_email: { companyId, email: data.email } },
    });
    if (existing) {
      throw new AppError("Já existe um funcionário com este e-mail nesta empresa", 409, "EMAIL_EXISTS");
    }

    const passwordHash = await bcrypt.hash(data.initialPassword, 10);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          companyId,
          roleId: role.id,
          name: data.name,
          email: data.email,
          passwordHash,
          status: "ACTIVE",
          mustChangePassword: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
          mustChangePassword: true,
          roleId: true,
          createdAt: true,
        },
      });

      await tx.permissionAuditLog.create({
        data: {
          companyId,
          actorUserId: req.auth!.userId,
          targetUserId: created.id,
          targetRoleId: role.id,
          action: "USER_CREATED_WITH_ROLE",
          details: { roleName: role.name },
        },
      });

      return created;
    });

    res.status(201).json({ user });
  })
);

usersRouter.patch(
  "/:id",
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req, res) => {
    const data = validateBody(updateUserSchema, req.body);
    const companyId = req.auth!.companyId;
    const id = getParam(req.params.id);

    const existing = await prisma.user.findFirst({
      where: { id, companyId },
      include: { role: true },
    });
    assertFound(existing, "Funcionário não encontrado");

    if (id === req.auth!.userId && data.status && data.status !== "ACTIVE") {
      throw new AppError("Você não pode bloquear, inativar ou desligar a própria conta", 400, "SELF_STATUS_CHANGE");
    }

    if (data.roleId) {
      const role = await prisma.role.findFirst({
        where: { id: data.roleId, companyId, isActive: true },
      });
      assertFound(role, "Cargo não encontrado nesta empresa");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const terminatedAt =
        data.status === "TERMINATED"
          ? existing.terminatedAt ?? new Date()
          : data.status === "ACTIVE"
            ? null
            : existing.terminatedAt;

      const user = await tx.user.update({
        where: { id },
        data: {
          name: data.name ?? existing.name,
          roleId: data.roleId ?? existing.roleId,
          status: data.status ?? existing.status,
          terminatedAt,
        },
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
          mustChangePassword: true,
          terminatedAt: true,
          roleId: true,
        },
      });

      // Revoga sessões ativas imediatamente se não estiver ACTIVE (RF006, RF007, RN008)
      if (data.status && data.status !== "ACTIVE") {
        await tx.session.updateMany({
          where: { userId: id, companyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      if (data.roleId && data.roleId !== existing.roleId) {
        await tx.permissionAuditLog.create({
          data: {
            companyId,
            actorUserId: req.auth!.userId,
            targetUserId: id,
            targetRoleId: data.roleId,
            action: "USER_ROLE_CHANGED",
            details: {
              previousRoleId: existing.roleId,
              newRoleId: data.roleId,
            },
          },
        });
      }

      if (data.status && data.status !== existing.status) {
        await tx.permissionAuditLog.create({
          data: {
            companyId,
            actorUserId: req.auth!.userId,
            targetUserId: id,
            action: "USER_STATUS_CHANGED",
            details: {
              previousStatus: existing.status,
              newStatus: data.status,
            },
          },
        });
      }

      return user;
    });

    res.json({ user: updated });
  })
);

usersRouter.post(
  "/:id/terminate",
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const id = getParam(req.params.id);

    if (id === req.auth!.userId) {
      throw new AppError("Não é possível desligar o próprio usuário autenticado", 400, "SELF_TERMINATION");
    }

    const existing = await prisma.user.findFirst({ where: { id, companyId } });
    assertFound(existing, "Funcionário não encontrado");

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          status: "TERMINATED",
          terminatedAt: new Date(),
        },
      });

      await tx.session.updateMany({
        where: { userId: id, companyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await tx.permissionAuditLog.create({
        data: {
          companyId,
          actorUserId: req.auth!.userId,
          targetUserId: id,
          action: "USER_TERMINATED",
          details: { previousStatus: existing.status },
        },
      });
    });

    res.json({ message: "Acesso revogado e histórico preservado com sucesso" });
  })
);

usersRouter.put(
  "/:id/permissions",
  requirePermission(PERMISSIONS.PERMISSIONS_GRANT),
  asyncHandler(async (req, res) => {
    const data = validateBody(permissionOverrideSchema, req.body);
    const companyId = req.auth!.companyId;
    const targetUserId = getParam(req.params.id);

    if (!ALL_PERMISSIONS.includes(data.permissionCode as (typeof ALL_PERMISSIONS)[number])) {
      throw new AppError("Código de permissão inválido", 400, "INVALID_PERMISSION");
    }

    const target = await prisma.user.findFirst({ where: { id: targetUserId, companyId } });
    assertFound(target, "Funcionário não encontrado");

    const override = await prisma.$transaction(async (tx) => {
      const saved = await tx.userPermissionOverride.upsert({
        where: {
          userId_permissionCode: {
            userId: targetUserId,
            permissionCode: data.permissionCode,
          },
        },
        update: {
          effect: data.effect,
          grantedById: req.auth!.userId,
          reason: data.reason ?? null,
        },
        create: {
          companyId,
          userId: targetUserId,
          permissionCode: data.permissionCode,
          effect: data.effect,
          grantedById: req.auth!.userId,
          reason: data.reason ?? null,
        },
      });

      await tx.permissionAuditLog.create({
        data: {
          companyId,
          actorUserId: req.auth!.userId,
          targetUserId,
          action: data.effect === "GRANT" ? "PERMISSION_GRANTED" : "PERMISSION_REVOKED",
          details: {
            permissionCode: data.permissionCode,
            effect: data.effect,
            reason: data.reason ?? null,
          },
        },
      });

      return saved;
    });

    res.json({ override });
  })
);

usersRouter.delete(
  "/:id/permissions/:permissionCode",
  requirePermission(PERMISSIONS.PERMISSIONS_GRANT),
  asyncHandler(async (req, res) => {
    const companyId = req.auth!.companyId;
    const targetUserId = getParam(req.params.id);
    const permissionCode = getParam(req.params.permissionCode);

    const existing = await prisma.userPermissionOverride.findFirst({
      where: { companyId, userId: targetUserId, permissionCode },
    });
    assertFound(existing, "Exceção de permissão não encontrada");

    await prisma.$transaction(async (tx) => {
      await tx.userPermissionOverride.delete({ where: { id: existing.id } });
      await tx.permissionAuditLog.create({
        data: {
          companyId,
          actorUserId: req.auth!.userId,
          targetUserId,
          action: "PERMISSION_OVERRIDE_REMOVED",
          details: { permissionCode, previousEffect: existing.effect },
        },
      });
    });

    res.json({ message: "Exceção de permissão removida" });
  })
);
