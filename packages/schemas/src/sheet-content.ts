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
  /** Cada apartado de «La obra» (fichas extensas). */
  aboutPartParagraphs: 3,
  aboutPartDeeper: 1,
  overviewParagraphs: 3,
  deeperParagraphs: 2,
  /** Palabras seguidas iguales a un fragmento que cuentan como copia (fichas extensas). */
  copyWords: 8,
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

/** Los apartados de «La obra», en su orden (specs/fichas-extensas.md). */
export const ABOUT_PARTS = ["ORIGIN", "PREMIERE", "LEGACY"] as const;
export const AboutPartNameSchema = z.enum(ABOUT_PARTS);
export type AboutPartName = z.infer<typeof AboutPartNameSchema>;

/** Un apartado: de 1 a 3 párrafos y hasta 1 en Profundizar. */
export const AboutPartSchema = z.strictObject({
  part: AboutPartNameSchema,
  paragraphs: z.array(ParagraphSchema).min(1).max(L.aboutPartParagraphs),
  deeper: z.array(ParagraphSchema).max(L.aboutPartDeeper),
});
export type AboutPart = z.infer<typeof AboutPartSchema>;

/**
 * «La obra» (F-03): «Origen y composición», «Estreno y recepción» y «Legado», en ese orden. Un
 * apartado sin nada respaldado no está.
 */
export const AboutSectionSchema = z.strictObject({
  parts: z
    .array(AboutPartSchema)
    .min(1)
    .max(ABOUT_PARTS.length)
    .refine(
      (parts) =>
        parts.every(
          (part, index) =>
            index === 0 ||
            ABOUT_PARTS.indexOf(parts[index - 1]!.part) < ABOUT_PARTS.indexOf(part.part),
        ),
      { message: "Los apartados van en orden y sin repetir" },
    ),
});
export type AboutSection = z.infer<typeof AboutSectionSchema>;

/** «Cómo es» (F-03): de 1 a 3 párrafos sobre su forma y hasta 2 en Profundizar. */
export const FormOverviewSectionSchema = z.strictObject({
  paragraphs: z.array(ParagraphSchema).min(1).max(L.overviewParagraphs),
  deeper,
});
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

/** Las palabras de un texto, sin mayúsculas, acentos ni signos. */
function wordsOf(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
}

/** Parte las palabras donde aparece un título: lo que hay a cada lado no se junta. */
function withoutTitles(words: string[], titles: readonly string[][]): string[][] {
  const runs: string[][] = [[]];
  for (let index = 0; index < words.length;) {
    const title = titles.find(
      (candidate) =>
        candidate.length > 0 && candidate.every((word, offset) => words[index + offset] === word),
    );
    if (title === undefined) {
      runs[runs.length - 1]!.push(words[index]!);
      index++;
    } else {
      runs.push([]);
      index += title.length;
    }
  }
  return runs;
}

/**
 * Si una afirmación copia su fragmento: 8 palabras seguidas o más iguales, sin contar mayúsculas,
 * acentos ni signos. Repetir el título de la obra o de un movimiento no cuenta (fichas extensas).
 */
export function isCopied(claim: string, fragment: string, titles: readonly string[]): boolean {
  const n = L.copyWords;
  const titleWords = titles.map(wordsOf).sort((a, b) => b.length - a.length);
  const grams = new Set<string>();
  for (const run of withoutTitles(wordsOf(fragment), titleWords)) {
    for (let index = 0; index + n <= run.length; index++) {
      grams.add(run.slice(index, index + n).join(" "));
    }
  }
  return withoutTitles(wordsOf(claim), titleWords).some((run) => {
    for (let index = 0; index + n <= run.length; index++) {
      if (grams.has(run.slice(index, index + n).join(" "))) return true;
    }
    return false;
  });
}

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
