import { readFile } from "node:fs/promises";
import type { LlmProvider } from "@music/ai";
import { type EvaluationContext, type SheetResult, WikidataIdSchema } from "@music/schemas";
import { z } from "zod";
import { ApiRejectedError, ApiUnavailableError, type EvaluationApi } from "./api-client.js";
import { type Llms, type SheetJob, newJob, resultOf, runPipeline } from "./pipeline.js";
import { PROMPT_VERSION } from "./prompts.js";
import type { Log } from "./runner.js";

/** Las obras de la evaluación (F-22), por su id de Wikidata: es el mismo en todas las bases. */
export const EvaluationWorksSchema = z
  .array(
    z.strictObject({
      wikidataId: WikidataIdSchema,
      /** Solo para leer el resumen: el título de verdad lo da la API. */
      title: z.string().trim().min(1).max(200),
    }),
  )
  .min(1)
  .max(20)
  .refine((works) => new Set(works.map((work) => work.wikidataId)).size === works.length, {
    message: "Hay una obra repetida",
  });
export type EvaluationWork = z.infer<typeof EvaluationWorksSchema>[number];

const WORKS_FILE = new URL("../evaluation-works.json", import.meta.url);

export async function loadEvaluationWorks(): Promise<EvaluationWork[]> {
  return EvaluationWorksSchema.parse(JSON.parse(await readFile(WORKS_FILE, "utf8")));
}

/** Quién redacta (y traduce) y quién repasa. */
export interface Combination {
  writer: string;
  reviewer: string;
}

/** Cada candidato redacta y traduce, y cada uno de los otros repasa (F-22). */
export function combinations(candidates: readonly string[]): Combination[] {
  if (new Set(candidates).size !== candidates.length) {
    throw new Error("Hay un candidato repetido");
  }
  if (candidates.length < 2) {
    throw new Error("Hacen falta al menos dos candidatos: uno redacta y otro repasa");
  }
  return candidates.flatMap((writer) =>
    candidates.filter((reviewer) => reviewer !== writer).map((reviewer) => ({ writer, reviewer })),
  );
}

export interface EvaluatedSheet {
  work: EvaluationWork;
  context: EvaluationContext;
  job: SheetJob;
  result: SheetResult;
}

export interface CombinationReport {
  combination: Combination;
  sheets: EvaluatedSheet[];
  /** Lo que tardó la combinación entera, con todas sus fichas. */
  ms: number;
}

export interface EvaluationReport {
  promptVersion: string;
  /** Las obras sin contexto, con el motivo. */
  skipped: { work: EvaluationWork; reason: string }[];
  combinations: CombinationReport[];
}

export interface EvaluationOptions {
  api: EvaluationApi;
  works: readonly EvaluationWork[];
  candidates: readonly string[];
  /** El proveedor de un modelo. Se crea uno por modelo y se reutiliza. */
  provider: (model: string) => LlmProvider;
  log: Log;
  now?: () => number;
}

/**
 * Genera las fichas de prueba de cada obra con cada combinación, sin reservar ni entregar nada
 * (F-22). Si Ollama no responde o la API rechaza el token, se para.
 */
export async function runEvaluation(options: EvaluationOptions): Promise<EvaluationReport> {
  const { api, log } = options;
  const now = options.now ?? Date.now;
  const plan = combinations(options.candidates);

  const contexts: { work: EvaluationWork; context: EvaluationContext }[] = [];
  const skipped: EvaluationReport["skipped"] = [];
  for (const work of options.works) {
    try {
      contexts.push({ work, context: await api.evaluationContext(work.wikidataId) });
      log(`${work.title}: contexto listo.`);
    } catch (error) {
      const notFound = error instanceof ApiRejectedError && error.status === 404;
      if (!(error instanceof ApiUnavailableError) && !notFound) throw error;
      skipped.push({ work, reason: error.message });
      log(`${work.title}: sin contexto (${error.message}). Sigo con las demás.`);
    }
  }
  if (contexts.length === 0)
    throw new Error("Ninguna obra tiene contexto: no hay nada que evaluar");

  const providers = new Map<string, LlmProvider>();
  const provider = (model: string) => {
    const found = providers.get(model) ?? options.provider(model);
    providers.set(model, found);
    return found;
  };

  const reports: CombinationReport[] = [];
  for (const [index, combination] of plan.entries()) {
    log(
      `Combinación ${index + 1} de ${plan.length}: redacta ${combination.writer} y repasa ${combination.reviewer}.`,
    );
    const llms: Llms = {
      writer: provider(combination.writer),
      reviewer: provider(combination.reviewer),
      translator: provider(combination.writer),
    };
    const jobs = contexts.map(({ context }, position) => newJob(`evaluacion-${position}`, context));
    const start = now();
    await runPipeline(jobs, llms);
    const ms = now() - start;
    const sheets = jobs.map((job, position) => ({
      ...contexts[position]!,
      job,
      result: resultOf(job, llms),
    }));
    const done = sheets.filter((sheet) => sheet.result.outcome === "DONE").length;
    log(`Hecha: ${done} de ${sheets.length} fichas en ${Math.round(ms / 1000)} s.`);
    reports.push({ combination, sheets, ms });
  }
  return { promptVersion: PROMPT_VERSION, skipped, combinations: reports };
}
