export const CANONICAL_ERROR_CODES = [
  'AUTH_REQUIRED',
  'INVALID_INPUT',
  'DIET_VIOLATION',
  'ALLERGEN_VIOLATION',
  'BUDGET_EXCEEDED',
  'RESTAURANT_CLOSED',
  'INVALID_CONFIRMATION',
  'CONFIRMATION_EXPIRED',
  'CART_CHANGED',
  'ORDER_NOT_FOUND',
  'ORDER_NOT_CANCELLABLE',
] as const;

export type CanonicalErrorCode = (typeof CANONICAL_ERROR_CODES)[number];

export interface AppErrorPayload {
  ok: false;
  error_code: CanonicalErrorCode;
  message: string;
  httpStatus: number;
  details?: Record<string, unknown>;
}

export class CommerceError extends Error {
  public readonly code: CanonicalErrorCode;
  public readonly httpStatus: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: CanonicalErrorCode,
    message: string,
    httpStatus?: number,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'CommerceError';
    this.code = code;
    this.httpStatus = httpStatus ?? defaultHttpStatusForCode(code);
    this.details = details;
  }

  toJSON(): AppErrorPayload {
    return {
      ok: false,
      error_code: this.code,
      message: this.message,
      httpStatus: this.httpStatus,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export function defaultHttpStatusForCode(code: CanonicalErrorCode): number {
  switch (code) {
    case 'AUTH_REQUIRED':
      return 401;
    case 'INVALID_INPUT':
      return 400;
    case 'DIET_VIOLATION':
    case 'ALLERGEN_VIOLATION':
    case 'BUDGET_EXCEEDED':
    case 'RESTAURANT_CLOSED':
    case 'ORDER_NOT_CANCELLABLE':
      return 422;
    case 'INVALID_CONFIRMATION':
      return 403;
    case 'CONFIRMATION_EXPIRED':
      return 410;
    case 'CART_CHANGED':
      return 409;
    case 'ORDER_NOT_FOUND':
      return 404;
  }
}
