import { LlmInvalidResponseError, type LlmProvider, type LlmRequest } from "@music/ai";
import {
  ABOUT_PARTS,
  type AboutPart,
  type AboutPartName,
  type AiFact,
  type Claim,
  type ContextFragment,
  type EvaluationContext,
  FACT_KINDS,
  type Paragraph,
  type SheetResult,
  type SheetTranslation,
  isCopied,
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
  WRITE_OVERVIEW_SYSTEM,
  WrittenOverviewSchema,
  type WrittenParagraph,
  WrittenPartSchema,
  factsToFind,
  fragmentData,
  workData,
  writePartSystem,
} from "./prompts.js";

/** Una respuesta que no cumple su esquema se pide otra vez, hasta 2 veces más (F-22). */
const ATTEMPTS = 3;
const TOKENS = { write: 4000, facts: 2000, review: 3000, translate: 8000 } as const;
/** Los fragmentos para buscar los datos básicos: con más, no caben en la ventana del modelo. */
const FACT_FRAGMENTS = 12;

/** Los modelos de cada papel. Redactar y repasar son siempre modelos distintos (F-22). */
export interface Llms {
  writer: LlmProvider;
  reviewer: LlmProvider;
  translator: LlmProvider;
}

/**
 * Cada parte que se redacta, se repasa y se puede redactar otra vez por separado: los tres
 * apartados de «La obra» y «Cómo es» (specs/fichas-extensas.md).
 */
export type BlockKey = AboutPartName | "OVERVIEW";
export const BLOCK_KEYS: readonly BlockKey[] = [...ABOUT_PARTS, "OVERVIEW"];

/** Un apartado o «Cómo es»: los dos tienen párrafos y Profundizar. */
export interface Block {
  paragraphs: Paragraph[];
  deeper: Paragraph[];
}

/** Dónde busca los fragmentos cada parte. */
const FRAGMENTS_OF: Record<BlockKey, keyof EvaluationContext["fragments"]> = {
  ORIGIN: "origin",
  PREMIERE: "premiere",
  LEGACY: "legacy",
  OVERVIEW: "form",
};

/** El motivo de un fallo, para el panel. Es un código, no un texto. */
export type FailureReason =
  | "FULL_ANALYSIS_NOT_SUPPORTED"
  | "WRITER_INVALID_RESPONSE"
  | "REVIEWER_INVALID_RESPONSE"
  | "NO_SUPPORTED_CLAIMS";

/** Lo que pasó con una ficha, para el resumen de la evaluación (F-22). */
export interface SheetStats {
  /** Afirmaciones que llegaron a comprobarse, también las de una parte redactada otra vez. */
  reviewed: number;
  /** Las que quitó el repaso. */
  removed: number;
  /** Las que se quitaron por copiar su fragmento, antes del repaso (fichas extensas). */
  copied: number;
  /** Respuestas que no cumplían el esquema, de cualquier modelo. */
  invalidResponses: number;
  /** Partes redactadas otra vez. */
  rewritten: number;
}

/** Una ficha en marcha. Las fases la van completando. */
export interface SheetJob {
  reservationId: string;
  context: EvaluationContext;
  /** Los fragmentos de cada parte, con su referencia corta, que es la misma en toda la ficha. */
  refs: Record<BlockKey, FragmentRef[]>;
  byRef: Map<string, ContextFragment>;
  blocks: Record<BlockKey, Block | null>;
  facts: AiFact[];
  /** Partes que el repaso dejó a menos de la mitad: se redactan otra vez, una sola vez. */
  rewrite: BlockKey[];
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
  const refs = Object.fromEntries(
    BLOCK_KEYS.map((key) => [key, toRefs(context.fragments[FRAGMENTS_OF[key]])]),
  ) as Record<BlockKey, FragmentRef[]>;
  return {
    reservationId,
    context,
    refs,
    byRef,
    blocks: { ORIGIN: null, PREMIERE: null, LEGACY: null, OVERVIEW: null },
    facts: [],
    rewrite: [],
    translation: null,
    // El análisis completo llega con los lotes de F-22: hasta entonces, solo fichas normales.
    failure: context.depth === "FULL" ? "FULL_ANALYSIS_NOT_SUPPORTED" : null,
    stats: { reviewed: 0, removed: 0, copied: 0, invalidResponses: 0, rewritten: 0 },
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

/**
 * De las referencias del modelo a los ids. Una afirmación que cita una referencia que no es de
 * los fragmentos de su parte se quita.
 */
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

/** Redacta una parte con sus fragmentos. Sin fragmentos no se pide nada: la parte no sale. */
async function writeBlock(llm: LlmProvider, job: SheetJob, key: BlockKey): Promise<boolean> {
  const refs = job.refs[key];
  if (refs.length === 0) {
    job.blocks[key] = null;
    return true;
  }
  const request = {
    prompt: JSON.stringify({ ...workData(job.context), fragmentos: fragmentData(refs) }),
    maxOutputTokens: TOKENS.write,
  };
  const written =
    key === "OVERVIEW"
      ? await ask(llm, job, {
          ...request,
          system: WRITE_OVERVIEW_SYSTEM,
          schema: WrittenOverviewSchema,
        })
      : await ask(llm, job, {
          ...request,
          system: writePartSystem(key),
          schema: WrittenPartSchema,
        });
  if (written === null) return false;
  const paragraphs = toParagraphs(written.paragraphs, refs);
  job.blocks[key] =
    paragraphs.length === 0 ? null : { paragraphs, deeper: toParagraphs(written.deeper, refs) };
  return true;
}

/** Los datos básicos que no tiene ninguna fuente verificada, buscados en Wikipedia (F-03). */
async function findFacts(llm: LlmProvider, job: SheetJob): Promise<boolean> {
  const known = new Set(job.context.facts.map((fact) => fact.value.kind));
  const missing = FACT_KINDS.filter((kind) => !known.has(kind));
  // Primero los del estreno y el origen, donde suelen estar las fechas y los lugares.
  const seenRefs = new Set<string>();
  const refs = (["PREMIERE", "ORIGIN", "OVERVIEW", "LEGACY"] as const)
    .flatMap((key) => job.refs[key])
    .filter(({ ref, fragment }) => {
      if (seenRefs.has(ref)) return false;
      seenRefs.add(ref);
      return fragment.type === "WIKIPEDIA" && fragment.owner === "WORK";
    })
    .slice(0, FACT_FRAGMENTS);
  if (missing.length === 0 || refs.length === 0) return true;
  const found = await ask(llm, job, {
    system: `${FIND_FACTS_SYSTEM}\n${factsToFind(missing)}`,
    prompt: JSON.stringify({ ...workData(job.context), fragmentos: fragmentData(refs) }),
    schema: FoundFactsSchema,
    maxOutputTokens: TOKENS.facts,
  });
  if (found === null) return false;
  const allowed = new Set(refs.map(({ ref }) => ref));
  const seen = new Set<string>();
  job.facts = found.facts.flatMap((fact) => {
    const fragment = job.byRef.get(fact.source);
    if (
      !missing.includes(fact.kind) ||
      seen.has(fact.kind) ||
      !allowed.has(fact.source) ||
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

/** Fase 1: el modelo de redactar escribe cada parte y busca los datos que faltan. */
export async function writeStage(jobs: readonly SheetJob[], llms: Llms): Promise<void> {
  for (const job of active(jobs)) {
    let ok = true;
    for (const key of BLOCK_KEYS) {
      ok = await writeBlock(llms.writer, job, key);
      if (!ok) break;
    }
    if (!ok) {
      job.failure = "WRITER_INVALID_RESPONSE";
      continue;
    }
    // Los datos que faltan son un complemento: si no salen, la ficha sigue sin ellos.
    if (!(await findFacts(llms.writer, job))) job.facts = [];
  }
}

/** Las afirmaciones de una parte, en orden: primero los párrafos y después Profundizar. */
const claimsOf = (block: Block | null): Claim[] =>
  block ? [...block.paragraphs, ...block.deeper].flatMap((paragraph) => paragraph.claims) : [];

/** Quita de una parte las afirmaciones que no pasan, y lo que se queda vacío. */
function filterBlock(block: Block, keep: (claim: Claim) => boolean): Block | null {
  const filter = (list: Paragraph[]) =>
    list.flatMap((paragraph) => {
      const claims = paragraph.claims.filter(keep);
      return claims.length === 0 ? [] : [{ claims }];
    });
  const paragraphs = filter(block.paragraphs);
  return paragraphs.length === 0 ? null : { paragraphs, deeper: filter(block.deeper) };
}

/** Los títulos de la obra y de sus movimientos: repetirlos no es copiar. */
function titlesOf(context: EvaluationContext): string[] {
  const { work } = context;
  return [
    work.title,
    work.titleEs,
    work.titleCa,
    ...context.movements.flatMap((movement) => Object.values(movement.title)),
  ].flatMap((title) => (title ? [title] : []));
}

/**
 * Quita lo que copia su fragmento y compara el resto con los fragmentos que cita, en una llamada
 * por parte. Devuelve cuántas afirmaciones tenía y cuántas quedan.
 */
async function reviewBlock(llm: LlmProvider, job: SheetJob, key: BlockKey) {
  const block = job.blocks[key];
  const claims = claimsOf(block);
  if (block === null || claims.length === 0) return { total: 0, kept: 0 };
  const fragments = new Map([...job.byRef.values()].map((fragment) => [fragment.id, fragment]));
  const titles = titlesOf(job.context);
  const original = claims.filter(
    (claim) =>
      !claim.fragmentIds.some((id) => isCopied(claim.text, fragments.get(id)?.text ?? "", titles)),
  );

  const supported = new Set<Claim>();
  if (original.length > 0) {
    const review = await ask(llm, job, {
      system: REVIEW_SYSTEM,
      prompt: JSON.stringify({
        afirmaciones: original.map((claim, index) => ({
          id: `C${index + 1}`,
          texto: claim.text,
          fragmentos: claim.fragmentIds.map((id) => fragments.get(id)?.text ?? ""),
        })),
      }),
      schema: ReviewSchema,
      maxOutputTokens: TOKENS.review,
    });
    if (review === null) return null;
    // Sin veredicto, o con un veredicto contradictorio, cuenta como sin respaldo.
    const verdicts = new Map<string, boolean>();
    for (const { claim, supported: value } of review.verdicts) {
      verdicts.set(claim, (verdicts.get(claim) ?? true) && value);
    }
    original.forEach((claim, index) => {
      if (verdicts.get(`C${index + 1}`) === true) supported.add(claim);
    });
  }
  job.blocks[key] = filterBlock(block, (claim) => supported.has(claim));
  job.stats.reviewed += claims.length;
  job.stats.copied += claims.length - original.length;
  job.stats.removed += original.length - supported.size;
  return { total: claims.length, kept: supported.size };
}

/**
 * Fase 2: se quita lo copiado y el modelo de repasar quita lo que no tiene respaldo. La primera
 * vez, una parte que pierde más de la mitad se marca para redactarla otra vez (F-03).
 */
export async function reviewStage(
  jobs: readonly SheetJob[],
  llms: Llms,
  options: { firstPass: boolean },
): Promise<void> {
  for (const job of active(jobs)) {
    const keys = options.firstPass ? BLOCK_KEYS : job.rewrite;
    for (const key of keys) {
      const result = await reviewBlock(llms.reviewer, job, key);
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

/** Fase 3: el modelo de redactar escribe otra vez las partes marcadas, una sola vez. */
export async function rewriteStage(jobs: readonly SheetJob[], llms: Llms): Promise<void> {
  for (const job of active(jobs)) {
    for (const key of job.rewrite) {
      if (!(await writeBlock(llms.writer, job, key))) {
        job.failure = "WRITER_INVALID_RESPONSE";
        break;
      }
      job.stats.rewritten++;
    }
  }
}

/** Todas las afirmaciones de la ficha, en orden. */
const allClaims = (job: SheetJob) => BLOCK_KEYS.flatMap((key) => claimsOf(job.blocks[key]));

/**
 * Fase 4: la traducción al catalán, texto a texto y con el mismo id, así que conserva las partes
 * y las citas. Si falla, la ficha se entrega sin catalán (F-22).
 */
export async function translateStage(jobs: readonly SheetJob[], llms: Llms): Promise<void> {
  for (const job of active(jobs)) {
    const claims = allClaims(job);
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

/** «La obra» con los apartados que tienen algo, en su orden, y «Cómo es». */
function sectionsOf(blocks: Record<BlockKey, Block | null>) {
  const parts: AboutPart[] = ABOUT_PARTS.flatMap((part) => {
    const block = blocks[part];
    return block === null ? [] : [{ part, ...block }];
  });
  return { about: parts.length === 0 ? null : { parts }, overview: blocks.OVERVIEW };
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
  const translate = (block: Block | null): Block | null =>
    block && { paragraphs: block.paragraphs.map(paragraph), deeper: block.deeper.map(paragraph) };
  const blocks = {
    ORIGIN: translate(job.blocks.ORIGIN),
    PREMIERE: translate(job.blocks.PREMIERE),
    LEGACY: translate(job.blocks.LEGACY),
    OVERVIEW: translate(job.blocks.OVERVIEW),
  };
  return {
    ...sectionsOf(blocks),
    analysis: null,
    facts: facts as { kind: AiFact["kind"]; value: string }[],
  };
}

/** Lo que se entrega a la API. Una sección vacía no se envía; sin ninguna, la ficha ha fallado. */
export function resultOf(job: SheetJob, llms: Llms): SheetResult {
  if (job.failure !== null) return { outcome: "FAILED", reason: job.failure };
  const { about, overview } = sectionsOf(job.blocks);
  if (about === null && overview === null) {
    return { outcome: "FAILED", reason: "NO_SUPPORTED_CLAIMS" };
  }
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
