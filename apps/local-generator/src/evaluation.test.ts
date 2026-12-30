import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LlmModels, LlmProvider, LlmRequest, LlmResult } from "@music/ai";
import type { ContextFragment, EvaluationContext } from "@music/schemas";
import { afterEach, describe, expect, it } from "vitest";
import { ApiRejectedError, ApiUnavailableError, type EvaluationApi } from "./api-client.js";
import {
  type EvaluationWork,
  combinations,
  loadEvaluationWorks,
  runEvaluation,
} from "./evaluation.js";
import {
  FIND_FACTS_SYSTEM,
  REVIEW_SYSTEM,
  TRANSLATE_SYSTEM,
  WRITE_OVERVIEW_SYSTEM,
  writePartSystem,
} from "./prompts.js";
import { saveReport } from "./report.js";

const FRAGMENT: ContextFragment = {
  id: "00000000-0000-4000-8000-000000000001",
  type: "WIKIPEDIA",
  owner: "WORK",
  language: "es",
  section: "Historia",
  text: "Se publicaron en 1725 y gustaron.",
  source: {
    title: "Las cuatro estaciones",
    url: "https://es.wikipedia.org/wiki/Las_cuatro_estaciones",
    license: "CC BY-SA 4.0",
    author: null,
    year: null,
  },
};

const context = (title: string): EvaluationContext => ({
  depth: "STANDARD",
  work: {
    code: "abc12",
    title,
    titleEs: title,
    titleCa: title,
    genre: "ORCHESTRAL",
    composer: { name: "Antonio Vivaldi", birthYear: 1678, deathYear: 1741 },
  },
  facts: [],
  movements: [],
  sourcesStatus: "OWN_ARTICLE",
  fragments: { origin: [FRAGMENT], premiere: [], legacy: [], form: [FRAGMENT] },
});

/** Un modelo falso que responde según las instrucciones que recibe. */
class ScriptedLlm implements LlmProvider {
  readonly name = "fake";
  readonly models: LlmModels;
  readonly systems: string[] = [];

  constructor(model: string) {
    this.models = { WRITE: model, LIGHT: model, VISION: model };
  }

  async generate<T>(request: LlmRequest<T>): Promise<LlmResult<T>> {
    this.systems.push(request.system);
    const data = request.schema.parse(this.#reply(request));
    return { data, model: this.models.WRITE, inputTokens: 0, outputTokens: 0 };
  }

  #reply(request: LlmRequest<unknown>): unknown {
    const claim = (text: string) => ({ text, sources: ["F1"] });
    if (request.system === writePartSystem("ORIGIN")) {
      return {
        paragraphs: [
          { claims: [claim("Se publicaron en 1725.")] },
          { claims: [claim("Fueron un éxito enorme.")] },
        ],
        deeper: [],
      };
    }
    if (request.system === WRITE_OVERVIEW_SYSTEM) {
      return { paragraphs: [{ claims: [claim("Son cuatro conciertos.")] }], deeper: [] };
    }
    if (request.system.startsWith(FIND_FACTS_SYSTEM)) return { facts: [] };
    const prompt = JSON.parse(request.prompt) as Record<string, { id: string; texto: string }[]>;
    if (request.system === REVIEW_SYSTEM) {
      return {
        verdicts: prompt.afirmaciones!.map(({ id, texto }) => ({
          claim: id,
          supported: !texto.includes("éxito enorme"),
        })),
      };
    }
    if (request.system === TRANSLATE_SYSTEM) {
      return {
        claims: prompt.textos!.map(({ id, texto }) => ({ id, text: `[ca] ${texto}` })),
        facts: [],
      };
    }
    throw new Error("Instrucciones inesperadas");
  }
}

const WORKS: EvaluationWork[] = [
  { wikidataId: "Q12016", title: "Las cuatro estaciones" },
  { wikidataId: "Q213728", title: "Variaciones Goldberg" },
  { wikidataId: "Q207732", title: "El Mesías" },
  { wikidataId: "Q231390", title: "Sinfonía n.º 40" },
];

/** La API de la evaluación: solo da contextos. No tiene reservar ni entregar. */
class FakeEvaluationApi implements EvaluationApi {
  requested: string[] = [];
  answers = new Map<string, EvaluationContext | Error>([
    ["Q12016", context("Las cuatro estaciones")],
    ["Q213728", new ApiUnavailableError("La API respondió SOURCES_UNAVAILABLE (HTTP 503)")],
    ["Q207732", new ApiRejectedError(404, "WORK_NOT_FOUND")],
    ["Q231390", context("Sinfonía n.º 40")],
  ]);

  async evaluationContext(wikidataId: string) {
    this.requested.push(wikidataId);
    const answer = this.answers.get(wikidataId)!;
    if (answer instanceof Error) throw answer;
    return answer;
  }
}

function evaluate(api: EvaluationApi, candidates: string[]) {
  const providers = new Map<string, ScriptedLlm>();
  let clock = 0;
  const run = runEvaluation({
    api,
    works: WORKS,
    candidates,
    provider: (model) => {
      const provider = providers.get(model) ?? new ScriptedLlm(model);
      providers.set(model, provider);
      return provider;
    },
    log: () => undefined,
    // Cada lectura del reloj avanza 30 s.
    now: () => (clock += 30_000),
  });
  return { run, providers };
}

let folder: string | undefined;
afterEach(async () => {
  if (folder !== undefined) await rm(folder, { recursive: true, force: true });
  folder = undefined;
});

describe("combinaciones de candidatos (F-22)", () => {
  it("cada candidato redacta y traduce, y cada uno de los otros repasa", () => {
    expect(combinations(["a", "b"])).toEqual([
      { writer: "a", reviewer: "b" },
      { writer: "b", reviewer: "a" },
    ]);
    expect(combinations(["a", "b", "c"])).toHaveLength(6);
  });

  it("con un solo candidato o uno repetido no empieza", () => {
    expect(() => combinations(["a"])).toThrow("al menos dos");
    expect(() => combinations(["a", "a"])).toThrow("repetido");
  });
});

describe("obras de la evaluación (F-22)", () => {
  it("son las 10 de la spec, por su id de Wikidata", async () => {
    const works = await loadEvaluationWorks();
    expect(works.map((work) => work.wikidataId)).toEqual([
      "Q12016",
      "Q213728",
      "Q207732",
      "Q231390",
      "Q12008",
      "Q611529",
      "Q2038498",
      "Q1324254",
      "Q11985",
      "Q1471875",
    ]);
  });
});

describe("evaluación de los modelos (F-22)", () => {
  it("hace cada obra con cada combinación, sin reservar ni entregar, y marca las que no tienen contexto", async () => {
    const api = new FakeEvaluationApi();
    const { run, providers } = evaluate(api, ["gemma4:12b", "ministral-3:14b"]);
    const report = await run;

    // Cada contexto se pide una sola vez, para todas las combinaciones.
    expect(api.requested).toEqual(["Q12016", "Q213728", "Q207732", "Q231390"]);
    expect(report.skipped).toEqual([
      { work: WORKS[1], reason: "La API respondió SOURCES_UNAVAILABLE (HTTP 503)" },
      { work: WORKS[2], reason: "La API rechazó la petición: WORK_NOT_FOUND (HTTP 404)" },
    ]);
    expect(report.combinations.map((entry) => entry.combination)).toEqual([
      { writer: "gemma4:12b", reviewer: "ministral-3:14b" },
      { writer: "ministral-3:14b", reviewer: "gemma4:12b" },
    ]);
    const [first] = report.combinations;
    expect(first!.sheets.map((sheet) => sheet.work.title)).toEqual([
      "Las cuatro estaciones",
      "Sinfonía n.º 40",
    ]);
    expect(first!.sheets[0]!.result).toMatchObject({
      outcome: "DONE",
      // Traduce el mismo que redacta.
      models: { writer: "gemma4:12b", reviewer: "ministral-3:14b", translator: "gemma4:12b" },
    });
    expect(first!.sheets[0]!.job.stats).toEqual({
      reviewed: 3,
      removed: 1,
      copied: 0,
      invalidResponses: 0,
      rewritten: 0,
    });
    expect(first!.ms).toBe(30_000);
    // Cada modelo hizo las dos obras antes de pasar al siguiente (F-22).
    expect(providers.get("gemma4:12b")!.systems.slice(0, 2)).toEqual([
      writePartSystem("ORIGIN"),
      WRITE_OVERVIEW_SYSTEM,
    ]);
  });

  it("con un solo candidato no pide nada a la API", async () => {
    const api = new FakeEvaluationApi();
    await expect(evaluate(api, ["gemma4:12b"]).run).rejects.toThrow("al menos dos");
    expect(api.requested).toEqual([]);
  });

  it("con el token rechazado, se para", async () => {
    const api = new FakeEvaluationApi();
    api.answers.set("Q12016", new ApiRejectedError(401, "UNAUTHORIZED"));
    await expect(evaluate(api, ["a", "b"]).run).rejects.toBeInstanceOf(ApiRejectedError);
  });

  it("guarda una ficha por obra y combinación, en los dos idiomas, y el resumen", async () => {
    const { run } = evaluate(new FakeEvaluationApi(), ["gemma4:12b", "ministral-3:14b"]);
    const report = await run;
    folder = await mkdtemp(join(tmpdir(), "evaluacion-"));
    const saved = await saveReport(folder, "2026-12-30_12-05", report);

    expect(saved).toBe(join(folder, "2026-12-30_12-05"));
    expect((await readdir(saved)).sort()).toEqual([
      "redacta-gemma4-12b_repasa-ministral-3-14b",
      "redacta-ministral-3-14b_repasa-gemma4-12b",
      "resumen.md",
    ]);
    const sheet = await readFile(
      join(saved, "redacta-gemma4-12b_repasa-ministral-3-14b", "Q12016.md"),
      "utf8",
    );
    expect(sheet).toContain("# Las cuatro estaciones");
    expect(sheet).toContain("## Castellano");
    expect(sheet).toContain("#### Origen y composición");
    expect(sheet).toContain("Se publicaron en 1725. [1]");
    expect(sheet).toContain("### Cómo es");
    // Lo que quitó el repaso no aparece.
    expect(sheet).not.toContain("éxito enorme");
    expect(sheet).toContain("## Català");
    expect(sheet).toContain("[ca] Se publicaron en 1725. [1]");
    expect(sheet).toContain(
      "1. Las cuatro estaciones, «Historia»: https://es.wikipedia.org/wiki/Las_cuatro_estaciones",
    );

    const summary = await readFile(join(saved, "resumen.md"), "utf8");
    expect(summary).toContain(
      "| gemma4:12b | ministral-3:14b | 2 | 0 | 15 s | 6 | 2 (33 %) | 0 (0 %) | 0 | 0 | 2 |",
    );
    expect(summary).toContain("Variaciones Goldberg (Q213728)");
    expect(summary).toContain("WORK_NOT_FOUND");
  });
});
