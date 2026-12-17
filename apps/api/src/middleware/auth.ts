import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { PermissionCode, resolveEffectivePermissions } from "@sgei/shared";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { AppError } from "../utils/errors";

export interface AuthContext {
  userId: string;
  companyId: string;
  companyCode: string;
  companyName: string;
  companySegment: "PHARMACY" | "BEVERAGE_LOGISTICS" | "GENERAL";
  roleId: string;
  roleName: string;
  name: string;
  email: string;
  sessionId: string;
  jti: string;
  mustChangePassword: boolean;
  permissions: PermissionCode[];
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

interface JwtPayload {
  sub: string;
  companyId: string;
  jti: string;
}

export const SESSION_COOKIE_NAME = "sgei_session";

export function authenticate(options: { allowFirstAccess?: boolean } = {}) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
      const header = req.headers.authorization;
      const bearerToken =
        header && header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : undefined;

      const token = cookieToken || bearerToken;
      if (!token) {
        throw new AppError("Token de autenticação não informado", 401, "UNAUTHORIZED");
      }

      let payload: JwtPayload;
      try {
        payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
      } catch {
        throw new AppError("Sessão inválida ou expirada", 401, "INVALID_TOKEN");
      }

      const session = await prisma.session.findUnique({
        where: { jti: payload.jti },
        include: {
          user: {
            include: {
              company: true,
              role: {
                include: { permissions: true },
              },
              permissionOverrides: true,
            },
          },
        },
      });

      if (!session || session.revokedAt || session.expiresAt < new Date()) {
        throw new AppError("Sessão expirada ou revogada", 401, "SESSION_REVOKED");
      }

      const user = session.user;
      if (user.companyId !== payload.companyId || !user.company.isActive) {
        throw new AppError("Acesso negado para esta empresa", 403, "COMPANY_INACTIVE");
      }

      if (user.status !== "ACTIVE") {
        throw new AppError("Usuário bloqueado, inativo ou desligado", 403, "USER_INACTIVE");
      }

      if (user.mustChangePassword && !options.allowFirstAccess) {
        throw new AppError(
          "Alteração obrigatória de senha no primeiro acesso",
          403,
          "PASSWORD_CHANGE_REQUIRED"
        );
      }

      const permissions = resolveEffectivePermissions(
        user.role.permissions.map((p) => p.permissionCode),
        user.permissionOverrides.map((o) => ({
          permissionCode: o.permissionCode,
          effect: o.effect,
        }))
      );

      req.auth = {
        userId: user.id,
        companyId: user.companyId,
        companyCode: user.company.code,
        companyName: user.company.name,
        companySegment: user.company.segment,
        roleId: user.roleId,
        roleName: user.role.name,
        name: user.name,
        email: user.email,
        sessionId: session.id,
        jti: session.jti,
        mustChangePassword: user.mustChangePassword,
        permissions,
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requirePermission(...required: PermissionCode[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError("Não autenticado", 401, "UNAUTHORIZED"));
    }

    const hasAll = required.every((perm) => req.auth!.permissions.includes(perm));
    if (!hasAll) {
      return next(
        new AppError("Você não possui permissão para executar esta operação", 403, "FORBIDDEN", {
          required,
        })
      );
    }

    next();
  };
}

export function requireAnyPermission(...required: PermissionCode[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError("Não autenticado", 401, "UNAUTHORIZED"));
    }

    const hasAny = required.some((perm) => req.auth!.permissions.includes(perm));
    if (!hasAny) {
      return next(
        new AppError("Você não possui permissão para executar esta operação", 403, "FORBIDDEN", {
          requiredAny: required,
        })
      );
    }

    next();
  };
}
