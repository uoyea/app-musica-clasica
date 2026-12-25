import { z } from "zod";
import { PageNumberSchema, paginated } from "./pagination.js";

/** Gravedad de un log, de menos a más. */
export const LOG_LEVELS = ["INFO", "WARN", "ERROR"] as const;
export const LogLevelSchema = z.enum(LOG_LEVELS);
export type LogLevel = z.infer<typeof LogLevelSchema>;

/** De dónde viene: la API o el navegador. */
export const LOG_SOURCES = ["SERVER", "WEB"] as const;
export const LogSourceSchema = z.enum(LOG_SOURCES);
export type LogSource = z.infer<typeof LogSourceSchema>;

/** Los logs se borran a los 90 días (F-18, ADR 0007). */
export const LOG_RETENTION_DAYS = 90;

/** Intervalos fijos del filtro de fechas. «Personalizado» manda `from` y `to` a mano. */
export const LOG_RANGES = ["24h", "7d", "30d", "all"] as const;
export type LogRange = (typeof LOG_RANGES)[number];
export const DEFAULT_LOG_RANGE: LogRange = "24h";

/** Límites de lo que manda un navegador. Puede ser falso o malicioso: nada más grande se acepta. */
export const CLIENT_LOG_LIMITS = {
  message: 1000,
  stack: 8000,
  path: 512,
  context: 100,
} as const;

const DateTimeSchema = z.iso.datetime({ offset: true });

/**
 * Filtros de los logs. La API recibe siempre un rango de fechas: la web calcula `from` y `to` a
 * partir del intervalo elegido.
 */
export const LogsQuerySchema = z
  .strictObject({
    from: DateTimeSchema,
    to: DateTimeSchema,
    level: LogLevelSchema.optional(),
    source: LogSourceSchema.optional(),
    requestId: z.uuid().optional(),
    page: PageNumberSchema,
  })
  .refine(({ from, to }) => Date.parse(from) <= Date.parse(to), { path: ["to"] });
export type LogsQuery = z.infer<typeof LogsQuerySchema>;

/** Lo que sale en cada fila de la lista, sin la traza para que la página pese poco en el móvil. */
export const LogSummarySchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  level: LogLevelSchema,
  source: LogSourceSchema,
  /** El módulo que lo escribió. */
  context: z.string().nullable(),
  message: z.string(),
  requestId: z.string().nullable(),
  /** Id interno, nunca el nombre ni el correo. */
  userId: z.uuid().nullable(),
  method: z.string().nullable(),
  /** Sin parámetros: `/api/admin/users/:id/role`. */
  path: z.string().nullable(),
  status: z.number().int().nullable(),
  durationMs: z.number().int().min(0).nullable(),
});
export type LogSummary = z.infer<typeof LogSummarySchema>;

export const LogListSchema = paginated(LogSummarySchema);
export type LogList = z.infer<typeof LogListSchema>;

export const LogDetailSchema = LogSummarySchema.extend({
  stack: z.string().nullable(),
  meta: z.record(z.string(), z.unknown()).nullable(),
});
export type LogDetail = z.infer<typeof LogDetailSchema>;

/**
 * Error que manda el navegador a `POST /api/logs/client`. Es público, así que rechaza los campos
 * desconocidos y limita cada uno. La API quita de la ruta lo que vaya tras `?` o `#`.
 */
export const ClientLogSchema = z.strictObject({
  message: z.string().trim().min(1).max(CLIENT_LOG_LIMITS.message),
  stack: z.string().max(CLIENT_LOG_LIMITS.stack).optional(),
  path: z.string().startsWith("/").max(CLIENT_LOG_LIMITS.path),
  /** Qué lo recogió: `window.onerror`, `unhandledrejection` o la página de error de Next. */
  context: z.string().trim().min(1).max(CLIENT_LOG_LIMITS.context).optional(),
});
export type ClientLog = z.infer<typeof ClientLogSchema>;

/** Límite del endpoint público de errores del navegador: 10 por minuto e IP. */
export const CLIENT_LOG_RATE_LIMIT = { limit: 10, ttlMs: 60_000 } as const;
