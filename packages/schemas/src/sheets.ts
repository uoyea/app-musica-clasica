import { z } from "zod";
import { ShortCodeSchema, SheetStatusSchema } from "./catalog.js";
import { LocaleSchema } from "./locale.js";
import { PageNumberSchema, paginated } from "./pagination.js";

/**
 * Peticiones de fichas y avisos (F-03, parte 1, y la cola de F-22). Pedir no llama a la IA ni a
 * ninguna fuente externa: solo deja la obra en la cola.
 */

/** Los avisos se borran a los 90 días, como los logs (F-03). */
export const NOTICE_RETENTION_DAYS = 90;
/** Como mucho se devuelven tantos avisos sin leer; los más nuevos primero. */
export const MAX_NOTICES = 20;

/** Lo que ve un Oyente de su petición de una obra. */
export const SheetRequestStateSchema = z.object({
  sheetStatus: SheetStatusSchema,
  /** Si esta persona ya la ha pedido y sigue pendiente. */
  requested: z.boolean(),
  /** Cuántas fichas tiene pendientes, entre obras y compositores. */
  pending: z.number().int().min(0),
  /** Cuántas puede tener a la vez. null para el SuperAdmin, que no tiene límite. */
  limit: z.number().int().min(1).nullable(),
});
export type SheetRequestState = z.infer<typeof SheetRequestStateSchema>;

export const NOTICE_TYPES = ["SHEET_READY", "SHEET_DISCARDED"] as const;
export const NoticeTypeSchema = z.enum(NOTICE_TYPES);
export type NoticeType = z.infer<typeof NoticeTypeSchema>;

const NoticeWorkSchema = z.object({
  code: ShortCodeSchema,
  /** La parte legible de la dirección, en el idioma pedido. */
  slug: z.string(),
  title: z.string(),
});

export const NoticeSchema = z.object({
  id: z.uuid(),
  type: NoticeTypeSchema,
  work: NoticeWorkSchema,
  createdAt: z.iso.datetime(),
});
export type Notice = z.infer<typeof NoticeSchema>;

export const NoticeListSchema = z.object({ items: z.array(NoticeSchema).max(MAX_NOTICES) });
export type NoticeList = z.infer<typeof NoticeListSchema>;

/** Estados de un trabajo de la cola de F-22. */
export const GENERATION_STATUSES = [
  "PENDING",
  "RESERVED",
  "DONE",
  "SKIPPED",
  "FAILED",
  "DISCARDED",
] as const;
export const GenerationStatusSchema = z.enum(GENERATION_STATUSES);
export type GenerationStatus = z.infer<typeof GenerationStatusSchema>;

/** Estados de una petición que aún está en la cola. */
export const OPEN_REQUEST_STATUSES = ["PENDING", "RESERVED", "FAILED"] as const;
export const OpenRequestStatusSchema = z.enum(OPEN_REQUEST_STATUSES);

export const AdminSheetRequestsQuerySchema = z.strictObject({
  page: PageNumberSchema,
  locale: LocaleSchema,
});
export type AdminSheetRequestsQuery = z.infer<typeof AdminSheetRequestsQuerySchema>;

/** En el panel se ve cuántas personas quieren cada ficha y desde cuándo, nunca quiénes (F-22). */
export const AdminSheetRequestSchema = z.object({
  id: z.uuid(),
  work: z.object({
    code: ShortCodeSchema,
    slug: z.string(),
    title: z.string(),
    composer: z.string(),
  }),
  people: z.number().int().min(1),
  requestedAt: z.iso.datetime(),
  status: OpenRequestStatusSchema,
});
export type AdminSheetRequest = z.infer<typeof AdminSheetRequestSchema>;

export const AdminSheetRequestListSchema = paginated(AdminSheetRequestSchema);
export type AdminSheetRequestList = z.infer<typeof AdminSheetRequestListSchema>;
