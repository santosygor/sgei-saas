export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST", details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function assertFound<T>(value: T | null | undefined, message = "Registro não encontrado"): asserts value is T {
  if (value === null || value === undefined) {
    throw new AppError(message, 404, "NOT_FOUND");
  }
}
