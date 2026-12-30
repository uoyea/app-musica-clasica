import { z } from "zod";

/**
 * El contenido de la ficha de una obra (F-03): secciones hechas de afirmaciones, cada una con los
 * fragmentos del RAG que la respaldan. Lo usan el generador del PC, la API al recibirlo y al
 * guardarlo, y la web al mostrarlo. Límites acordados con el autor el 2026-12-30.
 */
export const SHEET_CONTENT_LIMITS = {
  claimLength: 400,
  fragmentsPerClaim: 3,
  claimsPerParagraph: 6,
  aboutParagraphs: { min: 2, max: 4 },
  deeperParagraphs: 2,
  movementParagraphs: 12,
  movementTitleLength: 200,
  aiFacts: 10,
  aiFactValueLength: 200,
  quoteLength: 300,
  /** La ficha entera, tal como llega del generador (F-22). */
  deliveryBytes: 1024 * 1024,
} as const;
const L = SHEET_CONTENT_LIMITS;

/** Una o dos frases y los fragmentos que la respaldan. Las cifras se escriben con dígitos. */
export const ClaimSchema = z.strictObject({
  text: z.string().trim().min(1).max(L.claimLength),
  fragmentIds: z.array(z.uuid()).min(1).max(L.fragmentsPerClaim),
});
export type Claim = z.infer<typeof ClaimSchema>;

export const ParagraphSchema = z.strictObject({
  claims: z.array(ClaimSchema).min(1).max(L.claimsPerParagraph),
});
export type Paragraph = z.infer<typeof ParagraphSchema>;

const deeper = z.array(ParagraphSchema).max(L.deeperParagraphs);

/**
 * «La obra»: por qué se escribió, qué momento vivía el compositor, estreno y recepción. De 2 a 4
 * párrafos al redactarla; guardada puede quedar con 1 si el servidor descarta afirmaciones.
 */
export const AboutSectionSchema = z.strictObject({
  paragraphs: z.array(ParagraphSchema).min(1).max(L.aboutParagraphs.max),
  deeper,
});
export type AboutSection = z.infer<typeof AboutSectionSchema>;

/** «Cómo es» (F-03): un párrafo sobre su forma, sin Profundizar. La llevan todas las fichas. */
export const FormOverviewSectionSchema = z.strictObject({ paragraph: ParagraphSchema });
export type FormOverviewSection = z.infer<typeof FormOverviewSectionSchema>;

/**
 * «Forma y análisis» (specs/analisis-completo.md): un párrafo por
 * movimiento y hasta 2 en Profundizar. No repite lo que cuenta «Cómo es». Solo la llevan las obras
 * de la selección.
 */
export const FormAnalysisSectionSchema = z.strictObject({
  movements: z
    .array(
      z.strictObject({
        title: z.string().trim().min(1).max(L.movementTitleLength),
        paragraph: ParagraphSchema,
      }),
    )
    .min(1)
    .max(L.movementParagraphs),
  deeper,
});
export type FormAnalysisSection = z.infer<typeof FormAnalysisSectionSchema>;

/** Las secciones de F-03 que redacta el generador. Las demás llegan con sus specs. */
export const SHEET_SECTIONS = ["ABOUT", "FORM_OVERVIEW", "FORM_ANALYSIS"] as const;
export const SheetSectionSchema = z.enum(SHEET_SECTIONS);
export type SheetSection = z.infer<typeof SheetSectionSchema>;

/** Ficha normal, para cualquier obra, o con análisis completo, solo para la selección. */
export const SHEET_DEPTHS = ["STANDARD", "FULL"] as const;
export const SheetDepthSchema = z.enum(SHEET_DEPTHS);
export type SheetDepth = z.infer<typeof SheetDepthSchema>;

/** Datos básicos (F-03). La instrumentación y los movimientos tienen su propia forma. */
export const FACT_KINDS = [
  "YEAR",
  "PREMIERE_DATE",
  "PREMIERE_PLACE",
  "KEY",
  "INSTRUMENTS",
  "DURATION",
] as const;
export const FactKindSchema = z.enum(FACT_KINDS);
export type FactKind = z.infer<typeof FactKindSchema>;

/**
 * Un dato básico que la IA ha leído en Wikipedia (cuarta fuente de F-03). Cita el fragmento y el
 * texto exacto; el servidor comprueba que el texto está en el fragmento.
 */
export const AiFactSchema = z.strictObject({
  kind: FactKindSchema,
  value: z.string().trim().min(1).max(L.aiFactValueLength),
  fragmentId: z.uuid(),
  quote: z.string().trim().min(1).max(L.quoteLength),
});
export type AiFact = z.infer<typeof AiFactSchema>;

/**
 * Lo que dice un modelo cuando no encuentra un dato y lo rellena igual: «No disponible»,
 * «Desconocido», «No consta en el fragmento»… En castellano, catalán e inglés.
 */
const EMPTY_FACT_VALUE = new RegExp(
  "^(" +
    [
      "n/?a",
      "[-–—?]+",
      "ningun[oa]?",
      "none",
      "cap",
      "unknown",
      "desconocid[oa]s?",
      "desconeg(ut|uda|uts|udes)",
      "inciert[oa]",
      "sin datos",
      "sense dades",
      "no disponibles?",
      "not available",
      "no consta\\b.*",
      "no se (conoce|sabe|menciona|indica|especifica|dice)\\b.*",
      "no (especificad|indicad|mencionad)[oa]s?\\b.*",
      "no es (coneix|menciona|indica|especifica)\\b.*",
      "not (specified|mentioned|known|stated)\\b.*",
    ].join("|") +
    ")$",
);

/** Si el valor de un dato de la IA no dice nada. Ese dato no se guarda (F-03). */
export function isEmptyFactValue(value: string): boolean {
  const normalized = value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/[.;:!]+$/, "")
    .trim();
  return EMPTY_FACT_VALUE.test(normalized);
}

/**
 * La ficha en un idioma, tal como la entrega el generador, ya repasada: por eso «La obra» puede
 * llegar con un solo párrafo. El mínimo de 2 lo exige el generador a lo que redacta el modelo.
 */
export const SheetDraftSchema = z.strictObject({
  about: AboutSectionSchema.nullable(),
  overview: FormOverviewSectionSchema.nullable(),
  /** Solo en una ficha con análisis completo. */
  analysis: FormAnalysisSectionSchema.nullable(),
  facts: z.array(AiFactSchema).max(L.aiFacts),
});
export type SheetDraft = z.infer<typeof SheetDraftSchema>;

/** La traducción: las mismas secciones, citas y cifras. Los datos, solo con su valor traducido. */
export const SheetTranslationSchema = z.strictObject({
  about: AboutSectionSchema.nullable(),
  overview: FormOverviewSectionSchema.nullable(),
  analysis: FormAnalysisSectionSchema.nullable(),
  facts: z
    .array(
      z.strictObject({
        kind: FactKindSchema,
        value: z.string().trim().min(1).max(L.aiFactValueLength),
      }),
    )
    .max(L.aiFacts),
});
export type SheetTranslation = z.infer<typeof SheetTranslationSchema>;
