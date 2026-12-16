import { Router } from "express";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt, { SignOptions } from "jsonwebtoken";
import {
  DEFAULT_ROLE_TEMPLATES,
  changePasswordSchema,
  loginSchema,
  registerCompanySchema,
  resolveEffectivePermissions,
} from "@sgei/shared";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { authenticate } from "../../middleware/auth";
import { AppError } from "../../utils/errors";
import { asyncHandler, validateBody } from "../../utils/http";

export const authRouter = Router();

function signToken(userId: string, companyId: string, jti: string) {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  };
  return jwt.sign({ sub: userId, companyId, jti }, env.JWT_SECRET, options);
}

authRouter.post(
  "/register-company",
  asyncHandler(async (req, res) => {
    const data = validateBody(registerCompanySchema, req.body);

    const existing = await prisma.company.findUnique({ where: { code: data.companyCode } });
    if (existing) {
      throw new AppError("Identificador de empresa já está em uso", 409, "COMPANY_CODE_EXISTS");
    }

    const passwordHash = await bcrypt.hash(data.adminPassword, 10);

    const result = await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          code: data.companyCode,
          name: data.companyName,
          cnpj: data.cnpj ?? null,
        },
      });

      await tx.companySettings.create({
        data: {
          companyId: company.id,
        },
      });

      await tx.movementRuleConfig.createMany({
        data: [
          { companyId: company.id, movementType: "INBOUND", approvalMode: "NONE", requireReason: false },
          { companyId: company.id, movementType: "OUTBOUND", approvalMode: "NONE", requireReason: false },
          { companyId: company.id, movementType: "ADJUSTMENT_IN", approvalMode: "HIERARCHICAL_APPROVAL", requireReason: true },
          { companyId: company.id, movementType: "ADJUSTMENT_OUT", approvalMode: "HIERARCHICAL_APPROVAL", requireReason: true },
          { companyId: company.id, movementType: "DISCARD", approvalMode: "HIERARCHICAL_APPROVAL", requireReason: true },
          { companyId: company.id, movementType: "INVENTORY_ADJUSTMENT", approvalMode: "HIERARCHICAL_APPROVAL", requireReason: true },
        ],
      });

      let adminRoleId = "";
      for (const [roleName, template] of Object.entries(DEFAULT_ROLE_TEMPLATES)) {
        const role = await tx.role.create({
          data: {
            companyId: company.id,
            name: roleName,
            description: template.description,
            isSystem: roleName === "Administrador",
            permissions: {
              create: template.permissions.map((p) => ({ permissionCode: p })),
            },
          },
        });
        if (roleName === "Administrador") {
          adminRoleId = role.id;
        }
      }

      const adminUser = await tx.user.create({
        data: {
          companyId: company.id,
          roleId: adminRoleId,
          name: data.adminName,
          email: data.adminEmail.toLowerCase(),
          passwordHash,
          status: "ACTIVE",
          mustChangePassword: false,
        },
      });

      const jti = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
      await tx.session.create({
        data: {
          companyId: company.id,
          userId: adminUser.id,
          jti,
          expiresAt,
          userAgent: req.headers["user-agent"] ?? null,
          ipAddress: req.ip ?? null,
        },
      });

      return { company, adminUser, jti };
    });

    const token = signToken(result.adminUser.id, result.company.id, result.jti);

    res.status(201).json({
      token,
      user: {
        id: result.adminUser.id,
        name: result.adminUser.name,
        email: result.adminUser.email,
        mustChangePassword: false,
        companyId: result.company.id,
        companyCode: result.company.code,
        companyName: result.company.name,
        roleName: "Administrador",
        permissions: DEFAULT_ROLE_TEMPLATES.Administrador.permissions,
      },
    });
  })
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const data = validateBody(loginSchema, req.body);

    const company = await prisma.company.findUnique({
      where: { code: data.companyCode },
    });

    if (!company || !company.isActive) {
      throw new AppError("Credenciais ou identificador da empresa inválidos", 401, "INVALID_CREDENTIALS");
    }

    const user = await prisma.user.findUnique({
      where: {
        companyId_email: {
          companyId: company.id,
          email: data.email,
        },
      },
      include: {
        role: { include: { permissions: true } },
        permissionOverrides: true,
      },
    });

    if (!user) {
      throw new AppError("Credenciais ou identificador da empresa inválidos", 401, "INVALID_CREDENTIALS");
    }

    if (user.status !== "ACTIVE") {
      throw new AppError("Usuário bloqueado, inativo ou desligado", 403, "USER_INACTIVE");
    }

    const validPassword = await bcrypt.compare(data.password, user.passwordHash);
    if (!validPassword) {
      throw new AppError("Credenciais ou identificador da empresa inválidos", 401, "INVALID_CREDENTIALS");
    }

    const jti = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);

    await prisma.session.create({
      data: {
        companyId: company.id,
        userId: user.id,
        jti,
        expiresAt,
        userAgent: req.headers["user-agent"] ?? null,
        ipAddress: req.ip ?? null,
      },
    });

    const token = signToken(user.id, company.id, jti);
    const permissions = resolveEffectivePermissions(
      user.role.permissions.map((p) => p.permissionCode),
      user.permissionOverrides.map((o) => ({ permissionCode: o.permissionCode, effect: o.effect }))
    );

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        mustChangePassword: user.mustChangePassword,
        companyId: company.id,
        companyCode: company.code,
        companyName: company.name,
        roleName: user.role.name,
        permissions,
      },
    });
  })
);

authRouter.post(
  "/change-password",
  authenticate({ allowFirstAccess: true }),
  asyncHandler(async (req, res) => {
    const data = validateBody(changePasswordSchema, req.body);
    const auth = req.auth!;

    const user = await prisma.user.findUnique({ where: { id: auth.userId } });
    if (!user) {
      throw new AppError("Usuário não encontrado", 404, "NOT_FOUND");
    }

    const validCurrent = await bcrypt.compare(data.currentPassword, user.passwordHash);
    if (!validCurrent) {
      throw new AppError("Senha atual incorreta", 400, "INVALID_CURRENT_PASSWORD");
    }

    if (data.currentPassword === data.newPassword) {
      throw new AppError("A nova senha deve ser diferente da senha atual", 400, "SAME_PASSWORD");
    }

    const newHash = await bcrypt.hash(data.newPassword, 10);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newHash,
          mustChangePassword: false,
        },
      });

      // Revoga outras sessões antigas por segurança, mantendo a atual
      await tx.session.updateMany({
        where: {
          userId: user.id,
          jti: { not: auth.jti },
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    });

    res.json({ message: "Senha alterada com sucesso", mustChangePassword: false });
  })
);

authRouter.post(
  "/logout",
  authenticate({ allowFirstAccess: true }),
  asyncHandler(async (req, res) => {
    await prisma.session.update({
      where: { jti: req.auth!.jti },
      data: { revokedAt: new Date() },
    });
    res.json({ message: "Sessão encerrada com sucesso" });
  })
);

authRouter.get(
  "/me",
  authenticate({ allowFirstAccess: true }),
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    res.json({
      user: {
        id: auth.userId,
        name: auth.name,
        email: auth.email,
        mustChangePassword: auth.mustChangePassword,
        companyId: auth.companyId,
        companyCode: auth.companyCode,
        companyName: auth.companyName,
        roleId: auth.roleId,
        roleName: auth.roleName,
        permissions: auth.permissions,
      },
    });
  })
);
