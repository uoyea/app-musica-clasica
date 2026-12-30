import { z } from "zod";

/** Códigos estables de la API. La web los traduce; la API nunca devuelve textos para el usuario. */
export const ERROR_CODES = [
  "UNAUTHORIZED",
  "FORBIDDEN",
  "ONBOARDING_REQUIRED",
  "VALIDATION_ERROR",
  "ACCOUNT_EMAIL_MISMATCH",
  "ALREADY_ONBOARDED",
  "RATE_LIMITED",
  "NOT_FOUND",
  "INTERNAL_ERROR",
  "USER_NOT_FOUND",
  "USER_NOT_ONBOARDED",
  "SUPERADMIN_ROLE_FIXED",
  "LOG_NOT_FOUND",
  "WORK_NOT_FOUND",
  "COMPOSER_NOT_FOUND",
  "PORTRAIT_NOT_FOUND",
  "REQUEST_LIST_FULL",
  "REQUEST_NOT_FOUND",
  "RESERVATION_EXPIRED",
  "SOURCES_UNAVAILABLE",
] as const;

export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ErrorResponseSchema = z.object({ code: ErrorCodeSchema });
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
