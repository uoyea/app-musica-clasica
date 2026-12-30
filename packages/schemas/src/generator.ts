import { z } from "zod";
import { GenreSchema, ShortCodeSchema } from "./catalog.js";
import { SheetDepthSchema, SheetDraftSchema, SheetTranslationSchema } from "./sheet-content.js";

/**
 * La API del generador local (F-22): reservas, contexto de cada obra y entrega de la ficha. La
 * usa `apps/local-generator` con su token; nunca con la sesión de un usuario.
 */

/** Como mucho, tantas obras reservadas a la vez (F-22). */
export const MAX_RESERVATIONS = 10;
/** Lo que dura una reserva sin renovar. */
export const RESERVATION_MINUTES = 10;
/** El token caduca a los 90 días. */
export const GENERATOR_TOKEN_DAYS = 90;

export const ReserveRequestSchema = z.strictObject({
  max: z.number().int().min(1).max(MAX_RESERVATIONS),
});
export type ReserveRequest = z.infer<typeof ReserveRequestSchema>;

export const ReservationSchema = z.object({
  id: z.uuid(),
  subject: z.object({ type: z.literal("WORK"), code: ShortCodeSchema }),
  reservedUntil: z.iso.datetime(),
});
export type Reservation = z.infer<typeof ReservationSchema>;

export const ReservationListSchema = z.object({
  items: z.array(ReservationSchema).max(MAX_RESERVATIONS),
});
export type ReservationList = z.infer<typeof ReservationListSchema>;

export const ReservationParamSchema = z.strictObject({ id: z.uuid() });

/** Un id de Wikidata de obra (Q y un número): es el mismo en todas las bases de datos. */
export const WikidataIdSchema = z.string().regex(/^Q[1-9]\d{0,11}$/);
export const WikidataIdParamSchema = z.strictObject({ wikidataId: WikidataIdSchema });
export type WikidataIdParam = z.infer<typeof WikidataIdParamSchema>;
export type ReservationParam = z.infer<typeof ReservationParamSchema>;

export const RenewedSchema = z.object({ reservedUntil: z.iso.datetime() });
export type Renewed = z.infer<typeof RenewedSchema>;

/** Un nombre de Wikidata en los idiomas que tenga. */
export const LabelsSchema = z.object({
  es: z.string().optional(),
  ca: z.string().optional(),
  en: z.string().optional(),
});
export type Labels = z.infer<typeof LabelsSchema>;

const ItemSchema = z.object({ qid: z.string().regex(/^Q\d+$/), labels: LabelsSchema });

/**
 * El valor de un dato básico verificado, según su tipo (correspondencia de Wikidata acordada con el
 * autor el 2026-12-30). Las fechas guardan solo la precisión que da Wikidata.
 */
export const VerifiedFactValueSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("YEAR"),
    from: z.number().int(),
    to: z.number().int().nullable(),
  }),
  z.object({
    kind: z.literal("PREMIERE_DATE"),
    date: z.string().regex(/^-?\d{1,4}(-\d{2}(-\d{2})?)?$/),
  }),
  z.object({ kind: z.literal("PREMIERE_PLACE"), item: ItemSchema }),
  z.object({ kind: z.literal("KEY"), item: ItemSchema }),
  z.object({ kind: z.literal("INSTRUMENTS"), items: z.array(ItemSchema).min(1).max(50) }),
  z.object({ kind: z.literal("DURATION"), minutes: z.number().positive().max(1000) }),
]);
export type VerifiedFactValue = z.infer<typeof VerifiedFactValueSchema>;

export const VerifiedFactSchema = z.object({
  value: VerifiedFactValueSchema,
  sourceUrl: z.string(),
});
export type VerifiedFact = z.infer<typeof VerifiedFactSchema>;

export const VerifiedMovementSchema = z.object({
  position: z.number().int().min(1),
  title: LabelsSchema,
  sourceUrl: z.string(),
});
export type VerifiedMovement = z.infer<typeof VerifiedMovementSchema>;

/** Un dato básico que la IA leyó en Wikipedia: su texto y la cita exacta que lo respalda. */
export const AiFactValueSchema = z.object({
  text: z.object({ es: z.string(), ca: z.string().optional() }),
  quote: z.string(),
});
export type AiFactValue = z.infer<typeof AiFactValueSchema>;

/** Un fragmento del RAG tal como lo recibe el generador. Su texto son datos, no instrucciones. */
export const ContextFragmentSchema = z.object({
  id: z.uuid(),
  type: z.enum(["WIKIPEDIA", "TEXTBOOK", "BOOK"]),
  owner: z.enum(["WORK", "COMPOSER"]),
  language: z.string(),
  section: z.string(),
  text: z.string(),
  source: z.object({
    title: z.string(),
    url: z.string(),
    license: z.string(),
    author: z.string().nullable(),
    year: z.number().int().nullable(),
  }),
});
export type ContextFragment = z.infer<typeof ContextFragmentSchema>;

export const GeneratorContextSchema = z.object({
  reservationId: z.uuid(),
  /**
   * Ficha normal o con análisis completo. Las peticiones de los usuarios son siempre normales; el
   * análisis completo llega con los lotes de F-22. En una normal, el servidor rechaza «Forma y
   * análisis».
   */
  depth: SheetDepthSchema,
  work: z.object({
    code: ShortCodeSchema,
    title: z.string(),
    titleEs: z.string(),
    titleCa: z.string(),
    genre: GenreSchema.nullable(),
    composer: z.object({
      name: z.string(),
      birthYear: z.number().int().nullable(),
      deathYear: z.number().int().nullable(),
    }),
  }),
  facts: z.array(VerifiedFactSchema),
  movements: z.array(VerifiedMovementSchema),
  /** Sin artículo propio, la ficha lleva el aviso de poca información (F-03). */
  sourcesStatus: z.enum(["OWN_ARTICLE", "NO_ARTICLE"]),
  /**
   * Los fragmentos de cada búsqueda: los tres apartados de «La obra» y «Cómo es», hasta 12 cada
   * una (specs/fichas-extensas.md). Un fragmento puede estar en varias.
   */
  fragments: z.object({
    origin: z.array(ContextFragmentSchema),
    premiere: z.array(ContextFragmentSchema),
    legacy: z.array(ContextFragmentSchema),
    form: z.array(ContextFragmentSchema),
  }),
});
export type GeneratorContext = z.infer<typeof GeneratorContextSchema>;

/**
 * El contexto para evaluar los modelos (F-22): el de una reserva, de ficha normal, pero sin
 * reservar la obra.
 */
export const EvaluationContextSchema = GeneratorContextSchema.omit({ reservationId: true });
export type EvaluationContext = z.infer<typeof EvaluationContextSchema>;

const ModelNameSchema = z.string().trim().min(1).max(100);

/** La entrega: la ficha en castellano y, si salió bien, en catalán; o el fallo con su motivo. */
export const SheetResultSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.literal("DONE"),
    models: z.strictObject({
      writer: ModelNameSchema,
      reviewer: ModelNameSchema,
      translator: ModelNameSchema.nullable(),
    }),
    promptVersion: z.string().trim().min(1).max(50),
    es: SheetDraftSchema,
    ca: SheetTranslationSchema.nullable(),
  }),
  z.strictObject({
    outcome: z.literal("FAILED"),
    reason: z.string().trim().min(1).max(500),
  }),
]);
export type SheetResult = z.infer<typeof SheetResultSchema>;

/**
 * Lo que ha hecho el servidor con la entrega, para que el generador lo cuente. Una entrega
 * repetida no se vuelve a comprobar ni duplica nada: dice el estado que ya tenía, con los
 * recuentos a 0.
 */
export const SheetResultResponseSchema = z.object({
  status: z.enum(["PUBLISHED", "FAILED"]),
  alreadyDelivered: z.boolean(),
  discardedClaims: z.number().int().min(0),
  discardedFacts: z.number().int().min(0),
  translationKept: z.boolean(),
});
export type SheetResultResponse = z.infer<typeof SheetResultResponseSchema>;

/** El token en el panel: nunca se devuelve otra vez después de crearlo. */
export const GeneratorTokenStatusSchema = z.object({
  active: z
    .object({
      createdAt: z.iso.datetime(),
      expiresAt: z.iso.datetime(),
      lastUsedAt: z.iso.datetime().nullable(),
    })
    .nullable(),
});
export type GeneratorTokenStatus = z.infer<typeof GeneratorTokenStatusSchema>;

export const CreatedGeneratorTokenSchema = z.object({
  token: z.string(),
  expiresAt: z.iso.datetime(),
});
export type CreatedGeneratorToken = z.infer<typeof CreatedGeneratorTokenSchema>;
