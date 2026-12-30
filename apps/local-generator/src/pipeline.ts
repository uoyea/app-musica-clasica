import { LlmInvalidResponseError, type LlmProvider, type LlmRequest } from "@music/ai";
import {
  type AboutSection,
  type AiFact,
  type Claim,
  type ContextFragment,
  FACT_KINDS,
  type EvaluationContext,
  type FormOverviewSection,
  type Paragraph,
  type SheetResult,
  type SheetTranslation,
  isEmptyFactValue,
} from "@music/schemas";
import {
  FIND_FACTS_SYSTEM,
  FoundFactsSchema,
  type FragmentRef,
  PROMPT_VERSION,
  REVIEW_SYSTEM,
  ReviewSchema,
  TRANSLATE_SYSTEM,
  TranslationSchema,
  WRITE_ABOUT_SYSTEM,
  WRITE_OVERVIEW_SYSTEM,
  WrittenAboutSchema,
  type WrittenParagraph,
  WrittenOverviewSchema,
  factsToFind,
  fragmentData,
  workData,
} from "./prompts.js";

/** Una respuesta que no cumple su esquema se pide otra vez, hasta 2 veces más (F-22). */
const ATTEMPTS = 3;
const TOKENS = { write: 6000, facts: 2000, review: 3000, translate: 6000 } as const;

/** Los modelos de cada papel. Redactar y repasar son siempre modelos distintos (F-22). */
export interface Llms {
  writer: LlmProvider;
  reviewer: LlmProvider;
  translator: LlmProvider;
}

type SectionKey = "about" | "overview";
interface Sections {
  about: AboutSection | null;
  overview: FormOverviewSection | null;
}

/** El motivo de un fallo, para el panel. Es un código, no un texto. */
export type FailureReason =
  | "FULL_ANALYSIS_NOT_SUPPORTED"
  | "WRITER_INVALID_RESPONSE"
  | "REVIEWER_INVALID_RESPONSE"
  | "NO_SUPPORTED_CLAIMS";

/** Lo que pasó con una ficha, para el resumen de la evaluación (F-22). */
export interface SheetStats {
  /** Afirmaciones que vio el repaso, también las de una sección redactada otra vez. */
  reviewed: number;
  /** Las que quitó el repaso. */
  removed: number;
  /** Respuestas que no cumplían el esquema, de cualquier modelo. */
  invalidResponses: number;
  /** Secciones redactadas otra vez. */
  rewritten: number;
}

/** Una ficha en marcha. Las fases la van completando. */
export interface SheetJob {
  reservationId: string;
  context: EvaluationContext;
  /** Los fragmentos de cada sección, con su referencia corta. */
  refs: { about: FragmentRef[]; overview: FragmentRef[]; byRef: Map<string, ContextFragment> };
  sections: Sections;
  facts: AiFact[];
  /** Secciones que el repaso dejó a menos de la mitad: se redactan otra vez, una sola vez. */
  rewrite: SectionKey[];
  translation: SheetTranslation | null;
  failure: FailureReason | null;
  stats: SheetStats;
}

/** Prepara una ficha: asigna a cada fragmento su referencia corta (F1, F2…). */
export function newJob(reservationId: string, context: EvaluationContext): SheetJob {
  const byRef = new Map<string, ContextFragment>();
  const refOf = new Map<string, string>();
  const toRefs = (fragments: readonly ContextFragment[]) =>
    fragments.map((fragment) => {
      let ref = refOf.get(fragment.id);
      if (ref === undefined) {
        ref = `F${refOf.size + 1}`;
        refOf.set(fragment.id, ref);
        byRef.set(ref, fragment);
      }
      return { ref, fragment };
    });
  return {
    reservationId,
    context,
    refs: {
      about: toRefs(context.fragments.about),
      overview: toRefs(context.fragments.form),
      byRef,
    },
    sections: { about: null, overview: null },
    facts: [],
    rewrite: [],
    translation: null,
    // El análisis completo llega con los lotes de F-22: hasta entonces, solo fichas normales.
    failure: context.depth === "FULL" ? "FULL_ANALYSIS_NOT_SUPPORTED" : null,
    stats: { reviewed: 0, removed: 0, invalidResponses: 0, rewritten: 0 },
  };
}

const active = (jobs: readonly SheetJob[]) => jobs.filter((job) => job.failure === null);

/** Pide al modelo y, si la respuesta no cumple el esquema, lo intenta otra vez. */
async function ask<T>(
  llm: LlmProvider,
  job: SheetJob,
  request: Omit<LlmRequest<T>, "kind">,
): Promise<T | null> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      return (await llm.generate({ kind: "WRITE", ...request })).data;
    } catch (error) {
      if (!(error instanceof LlmInvalidResponseError)) throw error;
      job.stats.invalidResponses++;
    }
  }
  return null;
}

/** Las referencias que el modelo escribe a veces dentro del texto, como «(F1)» o «(F1, F2)». */
const INLINE_REFS = /\s*\(F\d+(?:\s*,\s*F\d+)*\)/g;

/** Quita del texto las referencias: el lector no sabe qué es F1 y las fuentes ya van aparte. */
export const withoutRefs = (text: string) => text.replace(INLINE_REFS, "").trim();

/** De las referencias del modelo a los ids. Una afirmación con una referencia inventada se quita. */
function toParagraph(written: WrittenParagraph, refs: readonly FragmentRef[]): Paragraph | null {
  const known = new Map(refs.map(({ ref, fragment }) => [ref, fragment.id]));
  const claims = written.claims.flatMap((claim) => {
    const ids = claim.sources.map((ref) => known.get(ref));
    if (ids.some((id) => id === undefined)) return [];
    const text = withoutRefs(claim.text);
    if (text === "") return [];
    return [{ text, fragmentIds: [...new Set(ids as string[])] }];
  });
  return claims.length === 0 ? null : { claims };
}

const toParagraphs = (written: readonly WrittenParagraph[], refs: readonly FragmentRef[]) =>
  written.flatMap((paragraph) => toParagraph(paragraph, refs) ?? []);

async function writeSection(llm: LlmProvider, job: SheetJob, key: SectionKey): Promise<boolean> {
  const refs = job.refs[key];
  if (refs.length === 0) {
    job.sections[key] = null;
    return true;
  }
  const prompt = JSON.stringify({ ...workData(job.context), fragmentos: fragmentData(refs) });
  if (key === "about") {
    const written = await ask(llm, job, {
      system: WRITE_ABOUT_SYSTEM,
      prompt,
      schema: WrittenAboutSchema,
      maxOutputTokens: TOKENS.write,
    });
    if (written === null) return false;
    const paragraphs = toParagraphs(written.paragraphs, refs);
    job.sections.about =
      paragraphs.length === 0 ? null : { paragraphs, deeper: toParagraphs(written.deeper, refs) };
    return true;
  }
  const written = await ask(llm, job, {
    system: WRITE_OVERVIEW_SYSTEM,
    prompt,
    schema: WrittenOverviewSchema,
    maxOutputTokens: TOKENS.write,
  });
  if (written === null) return false;
  const paragraph = toParagraph(written.paragraph, refs);
  job.sections.overview = paragraph === null ? null : { paragraph };
  return true;
}

/** Los datos básicos que no tiene ninguna fuente verificada, buscados en Wikipedia (F-03). */
async function findFacts(llm: LlmProvider, job: SheetJob): Promise<boolean> {
  const known = new Set(job.context.facts.map((fact) => fact.value.kind));
  const missing = FACT_KINDS.filter((kind) => !known.has(kind));
  const refs = [...job.refs.byRef]
    .filter(([, fragment]) => fragment.type === "WIKIPEDIA" && fragment.owner === "WORK")
    .map(([ref, fragment]) => ({ ref, fragment }));
  if (missing.length === 0 || refs.length === 0) return true;
  const found = await ask(llm, job, {
    system: `${FIND_FACTS_SYSTEM}\n${factsToFind(missing)}`,
    prompt: JSON.stringify({ ...workData(job.context), fragmentos: fragmentData(refs) }),
    schema: FoundFactsSchema,
    maxOutputTokens: TOKENS.facts,
  });
  if (found === null) return false;
  const seen = new Set<string>();
  job.facts = found.facts.flatMap((fact) => {
    const fragment = job.refs.byRef.get(fact.source);
    if (
      !missing.includes(fact.kind) ||
      seen.has(fact.kind) ||
      fragment?.type !== "WIKIPEDIA" ||
      // El modelo a veces rellena lo que no encuentra: «No disponible» no es un dato.
      isEmptyFactValue(fact.value)
    ) {
      return [];
    }
    seen.add(fact.kind);
    return [{ kind: fact.kind, value: fact.value, fragmentId: fragment.id, quote: fact.quote }];
  });
  return true;
}

/** Fase 1: el modelo de redactar escribe las secciones y busca los datos que faltan. */
export async function writeStage(jobs: readonly SheetJob[], llms: Llms): Promise<void> {
  for (const job of active(jobs)) {
    const ok =
      (await writeSection(llms.writer, job, "about")) &&
      (await writeSection(llms.writer, job, "overview")) &&
      (await findFacts(llms.writer, job));
    if (!ok) job.failure = "WRITER_INVALID_RESPONSE";
  }
}

/** Las afirmaciones de una sección, en orden. */
function claimsOf(sections: Sections, key: SectionKey): Claim[] {
  if (key === "about") {
    const about = sections.about;
    return about ? [...about.paragraphs, ...about.deeper].flatMap((p) => p.claims) : [];
  }
  return sections.overview?.paragraph.claims ?? [];
}

/** Quita de una sección las afirmaciones que no pasan, y lo que se queda vacío. */
function filterSection(sections: Sections, key: SectionKey, keep: (claim: Claim) => boolean) {
  const paragraphs = (list: Paragraph[]) =>
    list.flatMap((paragraph) => {
      const claims = paragraph.claims.filter(keep);
      return claims.length === 0 ? [] : [{ claims }];
    });
  if (key === "about" && sections.about) {
    const kept = paragraphs(sections.about.paragraphs);
    sections.about =
      kept.length === 0 ? null : { paragraphs: kept, deeper: paragraphs(sections.about.deeper) };
  }
  if (key === "overview" && sections.overview) {
    const [kept] = paragraphs([sections.overview.paragraph]);
    sections.overview = kept === undefined ? null : { paragraph: kept };
  }
}

/** Compara cada afirmación de una sección con los fragmentos que cita (una llamada por sección). */
async function reviewSection(llm: LlmProvider, job: SheetJob, key: SectionKey) {
  const claims = claimsOf(job.sections, key);
  if (claims.length === 0) return { total: 0, kept: 0 };
  const byId = new Map(
    job.context.fragments.about.concat(job.context.fragments.form).map((f) => [f.id, f]),
  );
  const review = await ask(llm, job, {
    system: REVIEW_SYSTEM,
    prompt: JSON.stringify({
      afirmaciones: claims.map((claim, index) => ({
        id: `C${index + 1}`,
        texto: claim.text,
        fragmentos: claim.fragmentIds.map((id) => byId.get(id)?.text ?? ""),
      })),
    }),
    schema: ReviewSchema,
    maxOutputTokens: TOKENS.review,
  });
  if (review === null) return null;
  // Sin veredicto, o con un veredicto contradictorio, cuenta como sin respaldo.
  const verdicts = new Map<string, boolean>();
  for (const { claim, supported } of review.verdicts) {
    verdicts.set(claim, (verdicts.get(claim) ?? true) && supported);
  }
  const supported = new Set(claims.filter((_, index) => verdicts.get(`C${index + 1}`) === true));
  filterSection(job.sections, key, (claim) => supported.has(claim));
  job.stats.reviewed += claims.length;
  job.stats.removed += claims.length - supported.size;
  return { total: claims.length, kept: supported.size };
}

/**
 * Fase 2: el modelo de repasar quita lo que no tiene respaldo. La primera vez, una sección que
 * pierde más de la mitad se marca para redactarla otra vez (F-03).
 */
export async function reviewStage(
  jobs: readonly SheetJob[],
  llms: Llms,
  options: { firstPass: boolean },
): Promise<void> {
  for (const job of active(jobs)) {
    const keys: SectionKey[] = options.firstPass ? ["about", "overview"] : job.rewrite;
    for (const key of keys) {
      const result = await reviewSection(llms.reviewer, job, key);
      if (result === null) {
        job.failure = "REVIEWER_INVALID_RESPONSE";
        break;
      }
      if (options.firstPass && result.total > 0 && result.kept < result.total / 2) {
        job.rewrite.push(key);
      }
    }
    if (!options.firstPass) job.rewrite = [];
  }
}

/** Fase 3: el modelo de redactar escribe otra vez las secciones marcadas, una sola vez. */
export async function rewriteStage(jobs: readonly SheetJob[], llms: Llms): Promise<void> {
  for (const job of active(jobs)) {
    for (const key of job.rewrite) {
      if (!(await writeSection(llms.writer, job, key))) {
        job.failure = "WRITER_INVALID_RESPONSE";
        break;
      }
      job.stats.rewritten++;
    }
  }
}

/**
 * Fase 4: la traducción al catalán, texto a texto y con el mismo id, así que conserva las secciones
 * y las citas. Si falla, la ficha se entrega sin catalán (F-22).
 */
export async function translateStage(jobs: readonly SheetJob[], llms: Llms): Promise<void> {
  for (const job of active(jobs)) {
    const claims = [...claimsOf(job.sections, "about"), ...claimsOf(job.sections, "overview")];
    if (claims.length === 0) continue;
    const translated = await ask(llms.translator, job, {
      system: TRANSLATE_SYSTEM,
      prompt: JSON.stringify({
        textos: claims.map((claim, index) => ({ id: `C${index + 1}`, texto: claim.text })),
        datos: job.facts.map((fact, index) => ({ id: `D${index + 1}`, texto: fact.value })),
      }),
      schema: TranslationSchema,
      maxOutputTokens: TOKENS.translate,
    });
    job.translation = translated === null ? null : buildTranslation(job, claims, translated);
  }
}

function buildTranslation(
  job: SheetJob,
  claims: readonly Claim[],
  translated: { claims: { id: string; text: string }[]; facts: { id: string; value: string }[] },
): SheetTranslation | null {
  const texts = new Map(translated.claims.map(({ id, text }) => [id, text]));
  const values = new Map(translated.facts.map(({ id, value }) => [id, value]));
  const textOf = new Map(claims.map((claim, index) => [claim, texts.get(`C${index + 1}`)]));
  if ([...textOf.values()].some((text) => text === undefined)) return null;
  const facts = job.facts.map((fact, index) => ({
    kind: fact.kind,
    value: values.get(`D${index + 1}`),
  }));
  if (facts.some((fact) => fact.value === undefined)) return null;

  const paragraph = (source: Paragraph): Paragraph => ({
    claims: source.claims.map((claim) => ({ ...claim, text: textOf.get(claim)! })),
  });
  const { about, overview } = job.sections;
  return {
    about: about && {
      paragraphs: about.paragraphs.map(paragraph),
      deeper: about.deeper.map(paragraph),
    },
    overview: overview && { paragraph: paragraph(overview.paragraph) },
    analysis: null,
    facts: facts as { kind: AiFact["kind"]; value: string }[],
  };
}

/** Lo que se entrega a la API. Una sección vacía no se envía; sin ninguna, la ficha ha fallado. */
export function resultOf(job: SheetJob, llms: Llms): SheetResult {
  if (job.failure !== null) return { outcome: "FAILED", reason: job.failure };
  const { about, overview } = job.sections;
  if (about === null && overview === null)
    return { outcome: "FAILED", reason: "NO_SUPPORTED_CLAIMS" };
  return {
    outcome: "DONE",
    models: {
      writer: llms.writer.models.WRITE,
      reviewer: llms.reviewer.models.WRITE,
      translator: job.translation === null ? null : llms.translator.models.WRITE,
    },
    promptVersion: PROMPT_VERSION,
    es: { about, overview, analysis: null, facts: job.facts },
    ca: job.translation,
  };
}

/**
 * Las fases, por tandas: todas las fichas pasan por un modelo antes de cambiar al siguiente, que
 * es lento (F-22).
 */
export async function runPipeline(jobs: readonly SheetJob[], llms: Llms): Promise<void> {
  await writeStage(jobs, llms);
  await reviewStage(jobs, llms, { firstPass: true });
  if (active(jobs).some((job) => job.rewrite.length > 0)) {
    await rewriteStage(jobs, llms);
    await reviewStage(jobs, llms, { firstPass: false });
  }
  await translateStage(jobs, llms);
}
