import { z } from "zod";
import { LocaleSchema } from "./locale.js";
import { ABOUT_PARTS, FACT_KINDS, SHEET_CONTENT_LIMITS } from "./sheet-content.js";

/**
 * Lo que ve el público de la ficha de una obra (specs/ficha-pagina.md): los datos básicos con su
 * fuente y, si la ficha está hecha, sus secciones y sus fuentes. Nunca lleva el texto de los
 * fragmentos: solo lo necesario para citar su documento.
 */

const L = SHEET_CONTENT_LIMITS;

/** Los tipos de documento que puede citar una ficha ([RAG](../../specs/rag.md)). */
export const SOURCE_TYPES = ["WIKIPEDIA", "TEXTBOOK", "BOOK"] as const;
export const SourceTypeSchema = z.enum(SOURCE_TYPES);
export type SourceType = z.infer<typeof SourceTypeSchema>;

/** Un documento citado. En la lista «Fuentes» sale una sola vez. */
export const SheetSourceSchema = z.object({
  id: z.uuid(),
  type: SourceTypeSchema,
  title: z.string(),
  /** De los libros y el manual. En Wikipedia, nulo. */
  author: z.string().nullable(),
  year: z.number().int().nullable(),
  url: z.string(),
  license: z.string(),
  language: z.string(),
});
export type SheetSource = z.infer<typeof SheetSourceSchema>;

/** Una cita: el documento y la sección del fragmento en que se apoya. */
export const CitationSchema = z.object({
  sourceId: z.uuid(),
  section: z.string(),
});
export type Citation = z.infer<typeof CitationSchema>;

export const ViewClaimSchema = z.object({
  text: z.string(),
  citations: z.array(CitationSchema).min(1).max(L.fragmentsPerClaim),
});
export type ViewClaim = z.infer<typeof ViewClaimSchema>;

export const ViewParagraphSchema = z.object({ claims: z.array(ViewClaimSchema).min(1) });
export type ViewParagraph = z.infer<typeof ViewParagraphSchema>;

export const ViewAboutSectionSchema = z.object({
  parts: z
    .array(
      z.object({
        part: z.enum(ABOUT_PARTS),
        paragraphs: z.array(ViewParagraphSchema).min(1),
        deeper: z.array(ViewParagraphSchema),
      }),
    )
    .min(1),
});
export type ViewAboutSection = z.infer<typeof ViewAboutSectionSchema>;

export const ViewOverviewSectionSchema = z.object({
  paragraphs: z.array(ViewParagraphSchema).min(1),
  deeper: z.array(ViewParagraphSchema),
});
export type ViewOverviewSection = z.infer<typeof ViewOverviewSectionSchema>;

/** El valor de un dato, ya en el idioma pedido. Las fechas y los números los formatea la web. */
export const FactDisplaySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("YEARS"), from: z.number().int(), to: z.number().int().nullable() }),
  /** Con la precisión que dé la fuente: año, año y mes, o fecha completa. */
  z.object({ type: z.literal("DATE"), date: z.string() }),
  z.object({ type: z.literal("MINUTES"), minutes: z.number().positive() }),
  z.object({ type: z.literal("LABELS"), labels: z.array(z.string()).min(1) }),
  /** Un dato leído por la IA: su texto tal cual. */
  z.object({ type: z.literal("TEXT"), text: z.string() }),
]);
export type FactDisplay = z.infer<typeof FactDisplaySchema>;

/** De dónde sale un dato: verificado (con su enlace) o leído por la IA en un fragmento citado. */
export const FactOriginSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("VERIFIED"),
    source: z.enum(["WIKIDATA", "IMSLP", "MUSICBRAINZ"]),
    url: z.string().nullable(),
  }),
  z.object({
    type: z.literal("AI"),
    citation: CitationSchema,
    /** Hasta que un Admin lo confirma (F-17), lleva la marca de IA. */
    confirmed: z.boolean(),
  }),
]);
export type FactOrigin = z.infer<typeof FactOriginSchema>;

export const ViewFactSchema = z.object({
  kind: z.enum(FACT_KINDS),
  display: FactDisplaySchema,
  origin: FactOriginSchema,
});
export type ViewFact = z.infer<typeof ViewFactSchema>;

export const ViewMovementSchema = z.object({
  position: z.number().int().min(1),
  /** En el idioma pedido, o en el que tenga la fuente. */
  title: z.string(),
  key: z.string().nullable(),
  url: z.string().nullable(),
});
export type ViewMovement = z.infer<typeof ViewMovementSchema>;

/** La ficha hecha. `locale` es el idioma del contenido, que puede no ser el pedido. */
export const WorkSheetViewSchema = z.object({
  locale: LocaleSchema,
  about: ViewAboutSectionSchema.nullable(),
  overview: ViewOverviewSectionSchema.nullable(),
  /** La obra no tiene artículo propio: la ficha avisa de que hay poca información (F-03). */
  lowInformation: z.boolean(),
});
export type WorkSheetView = z.infer<typeof WorkSheetViewSchema>;
