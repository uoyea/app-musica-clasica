import type { ClientLog, LogLevel } from "@music/schemas";
import { z } from "zod";
import type { Prisma } from "../generated/prisma/client.js";
import { redactSecrets, stripQuery } from "./redact.js";

export type LogRow = Prisma.AppLogCreateManyInput;

/** Tamaños de las columnas de `app_logs`. Lo que pase se recorta. */
const MAX = { context: 100, message: 2000, requestId: 64, method: 10, path: 512, stack: 16000 };

/** Campos de pino y de pino-http que no van a `meta`. */
const KNOWN_KEYS = new Set([
  "level",
  "time",
  "pid",
  "hostname",
  "msg",
  "context",
  "req",
  "res",
  "err",
  "responseTime",
  "route",
  "userId",
]);

const UuidSchema = z.uuid();

/** Una línea de pino ya convertida en objeto. Todo es opcional: no se confía en su forma. */
export interface PinoRecord {
  level?: unknown;
  msg?: unknown;
  context?: unknown;
  req?: { id?: unknown; method?: unknown };
  res?: { statusCode?: unknown };
  err?: { message?: unknown; stack?: unknown };
  responseTime?: unknown;
  route?: unknown;
  userId?: unknown;
  event?: unknown;
  [key: string]: unknown;
}

const text = (value: unknown, max: number): string | null =>
  typeof value === "string" && value !== "" ? redactSecrets(value).slice(0, max) : null;

const integer = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;

function levelOf(level: unknown): LogLevel | null {
  if (typeof level !== "number" || level < 30) return null;
  if (level >= 50) return "ERROR";
  return level >= 40 ? "WARN" : "INFO";
}

/** El módulo de una ruta: `/api/admin/users/:id/role` → `admin`. */
function moduleOf(route: string | null): string | null {
  return route?.split("/").find((part) => part !== "" && part !== "api") ?? null;
}

/** Copia los valores quitando secretos de cada texto. */
function redactDeep(value: unknown): Prisma.InputJsonValue | null {
  if (typeof value === "string") return redactSecrets(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map((item) => redactDeep(item));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redactDeep(item)]));
  }
  return null;
}

/** Un mensaje de Nest que trae la traza dentro: la primera línea es el mensaje. */
function splitStack(message: string | null): { message: string | null; stack: string | null } {
  if (message === null || !/\n\s+at /.test(message)) return { message, stack: null };
  return { message: message.split("\n", 1)[0] ?? message, stack: message };
}

/**
 * La fila que se guarda de una línea de pino, o null si no se guarda (F-18): las peticiones con
 * respuesta menor que 500 y la información que no sea un evento con nombre.
 */
export function toLogRow(record: PinoRecord): LogRow | null {
  const level = levelOf(record.level);
  if (level === null) return null;

  const isRequest = typeof record.responseTime === "number";
  const status = integer(record.res?.statusCode);
  if (isRequest && (status === null || status < 500)) return null;
  const event = typeof record.event === "string" ? record.event : null;
  if (!isRequest && level === "INFO" && event === null) return null;

  const route = isRequest ? text(record.route, MAX.path) : null;
  const split = splitStack(text(record.err?.message, MAX.message) ?? text(record.msg, MAX.message));
  const meta = Object.fromEntries(Object.entries(record).filter(([key]) => !KNOWN_KEYS.has(key)));
  const userId = UuidSchema.safeParse(record.userId);

  return {
    level,
    source: "SERVER",
    context: text(record.context, MAX.context) ?? moduleOf(route),
    message: split.message?.slice(0, MAX.message) ?? "",
    requestId: text(record.req?.id, MAX.requestId),
    userId: userId.success ? userId.data : null,
    method: isRequest ? text(record.req?.method, MAX.method) : null,
    path: route,
    status: isRequest ? status : null,
    durationMs: isRequest ? integer(record.responseTime) : null,
    stack: text(record.err?.stack, MAX.stack) ?? split.stack?.slice(0, MAX.stack) ?? null,
    meta: Object.keys(meta).length > 0 ? (redactDeep(meta) ?? undefined) : undefined,
  };
}

/** La fila de un error del navegador. Ya viene validado por `ClientLogSchema`. */
export function clientLogRow(log: ClientLog): LogRow {
  return {
    level: "ERROR",
    source: "WEB",
    context: text(log.context, MAX.context),
    message: redactSecrets(log.message).slice(0, MAX.message),
    path: redactSecrets(stripQuery(log.path)).slice(0, MAX.path),
    stack: text(log.stack, MAX.stack),
  };
}
