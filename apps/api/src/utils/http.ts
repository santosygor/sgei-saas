import { Request, Response, NextFunction, RequestHandler } from "express";
import { ZodType } from "zod";
import { AppError } from "./errors";

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function validateBody<T>(schema: ZodType<T, any, any>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new AppError("Dados inválidos", 400, "VALIDATION_ERROR", parsed.error.flatten());
  }
  return parsed.data;
}

export function getParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export function getPagination(query: Request["query"]) {
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}
