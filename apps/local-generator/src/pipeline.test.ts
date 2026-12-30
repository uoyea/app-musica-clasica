import { FakeLlmProvider, type LlmModels, LlmUnavailableError } from "@music/ai";
import type { ContextFragment, GeneratorContext } from "@music/schemas";
import { describe, expect, it } from "vitest";
import { type Llms, newJob, resultOf, runPipeline, withoutRefs } from "./pipeline.js";
import { PROMPT_VERSION } from "./prompts.js";

const PREMIERE = "00000000-0000-4000-8000-000000000001";
const LIFE = "00000000-0000-4000-8000-000000000002";
const FORM = "00000000-0000-4000-8000-000000000003";

const fragment = (
  id: string,
  text: string,
  changes: Partial<ContextFragment> = {},
): ContextFragment => ({
  id,
  type: "WIKIPEDIA",
  owner: "WORK",
  language: "es",
  section: "Introducción",
  text,
  source: {
    title: "Artículo",
    url: "https://es.wikipedia.org/wiki/X",
    license: "CC BY-SA 4.0",
    author: null,
    year: null,
  },
  ...changes,
});

function context(changes: Partial<GeneratorContext> = {}): GeneratorContext {
  const premiere = fragment(
    PREMIERE,
    "Se estrenó el 22 de diciembre de 1808 en Viena. Dura unos 33 minutos.",
  );
  return {
    reservationId: "01890a5d-ac96-774b-bcce-b302099a8057",
    depth: "STANDARD",
    work: {
      code: "abc12",
      title: "Symphony No. 5",
      titleEs: "Sinfonía n.º 5",
      titleCa: "Simfonia núm. 5",
      genre: "ORCHESTRAL",
      composer: { name: "Ludwig van Beethoven", birthYear: 1770, deathYear: 1827 },
    },
    facts: [
      {
        value: { kind: "YEAR", from: 1804, to: 1808 },
        sourceUrl: "https://www.wikidata.org/wiki/Q1",
      },
    ],
    movements: [],
    sourcesStatus: "OWN_ARTICLE",
    fragments: {
      about: [premiere, fragment(LIFE, "Beethoven vivía en Viena.", { owner: "COMPOSER" })],
      form: [premiere, fragment(FORM, "Tiene cuatro movimientos.", { type: "TEXTBOOK" })],
    },
    ...changes,
  };
}

const models = (name: string): LlmModels => ({ WRITE: name, LIGHT: name, VISION: name });
const claim = (text: string, sources: string[]) => ({ text, sources });
const verdicts = (...supported: boolean[]) => ({
  verdicts: supported.map((value, index) => ({ claim: `C${index + 1}`, supported: value })),
});

const ABOUT = {
  paragraphs: [
    {
      claims: [
        claim("Se estrenó en Viena en 1808.", ["F1"]),
        claim("Fue un éxito enorme.", ["F2"]),
      ],
    },
    { claims: [claim("Beethoven vivía en Viena.", ["F2"]), claim("Cita inventada.", ["F9"])] },
  ],
  deeper: [],
};
const OVERVIEW = { paragraph: { claims: [claim("Tiene cuatro movimientos.", ["F3"])] } };
const FACTS = {
  facts: [
    { kind: "DURATION", value: "unos 33 minutos", source: "F1", quote: "Dura unos 33 minutos." },
    // Ya está verificado en Wikidata: se ignora.
    { kind: "YEAR", value: "1808", source: "F1", quote: "1808" },
    // No es un dato, aunque cite el fragmento: se ignora.
    { kind: "INSTRUMENTS", value: "No disponible", source: "F1", quote: "Dura unos 33 minutos." },
  ],
};

function llms(replies: { writer: unknown[]; reviewer: unknown[]; translator: unknown[] }) {
  const writer = new FakeLlmProvider(replies.writer, { models: models("gemma4:12b") });
  const reviewer = new FakeLlmProvider(replies.reviewer, { models: models("ministral-3:14b") });
  const translator = new FakeLlmProvider(replies.translator, { models: models("traductor:7b") });
  return { writer, reviewer, translator } satisfies Llms;
}

async function generate(replies: Parameters<typeof llms>[0], ctx = context()) {
  const fakes = llms(replies);
  const job = newJob(ctx.reservationId, ctx);
  await runPipeline([job], fakes);
  return { result: resultOf(job, fakes), fakes, job };
}

describe("referencias escritas en el texto", () => {
  it("se quitan: el lector no sabe qué es F1", () => {
    expect(withoutRefs("Se estrenó en 1808 (F1). Gustó poco (F1, F2).")).toBe(
      "Se estrenó en 1808. Gustó poco.",
    );
    expect(withoutRefs("La fuente F1 dice algo.")).toBe("La fuente F1 dice algo.");
  });
});

describe("cadena de una ficha (F-03 y F-22)", () => {
  it("redacta, repasa, traduce y entrega con los ids de los fragmentos y sus modelos", async () => {
    const { result, fakes } = await generate({
      writer: [ABOUT, OVERVIEW, FACTS],
      // «La obra»: la afirmación con una referencia inventada ya no llega al repaso.
      reviewer: [verdicts(true, false, true), verdicts(true)],
      translator: [
        {
          claims: [
            { id: "C1", text: "Es va estrenar a Viena el 1808." },
            { id: "C2", text: "Beethoven vivia a Viena." },
            { id: "C3", text: "Té quatre moviments." },
          ],
          facts: [{ id: "D1", value: "uns 33 minuts" }],
        },
      ],
    });
    expect(result).toEqual({
      outcome: "DONE",
      models: { writer: "gemma4:12b", reviewer: "ministral-3:14b", translator: "traductor:7b" },
      promptVersion: PROMPT_VERSION,
      es: {
        about: {
          paragraphs: [
            { claims: [{ text: "Se estrenó en Viena en 1808.", fragmentIds: [PREMIERE] }] },
            { claims: [{ text: "Beethoven vivía en Viena.", fragmentIds: [LIFE] }] },
          ],
          deeper: [],
        },
        overview: {
          paragraph: { claims: [{ text: "Tiene cuatro movimientos.", fragmentIds: [FORM] }] },
        },
        analysis: null,
        facts: [
          {
            kind: "DURATION",
            value: "unos 33 minutos",
            fragmentId: PREMIERE,
            quote: "Dura unos 33 minutos.",
          },
        ],
      },
      ca: {
        about: {
          paragraphs: [
            { claims: [{ text: "Es va estrenar a Viena el 1808.", fragmentIds: [PREMIERE] }] },
            { claims: [{ text: "Beethoven vivia a Viena.", fragmentIds: [LIFE] }] },
          ],
          deeper: [],
        },
        overview: {
          paragraph: { claims: [{ text: "Té quatre moviments.", fragmentIds: [FORM] }] },
        },
        analysis: null,
        facts: [{ kind: "DURATION", value: "uns 33 minuts" }],
      },
    });
    // Las fuentes van como datos, nunca en las instrucciones.
    const write = fakes.writer.requests[0]!;
    expect(write.system).not.toContain("22 de diciembre");
    expect(write.prompt).toContain("Se estrenó el 22 de diciembre de 1808");
    // El repaso recibe cada afirmación con el texto de lo que cita.
    expect(fakes.reviewer.requests[0]!.prompt).toContain("Beethoven vivía en Viena.");
  });

  it("si el repaso quita más de la mitad, la redacta otra vez, una sola vez", async () => {
    const { result, fakes, job } = await generate({
      writer: [
        ABOUT,
        OVERVIEW,
        { facts: [] },
        { paragraphs: ABOUT.paragraphs.slice(0, 1).concat(ABOUT.paragraphs[0]!), deeper: [] },
      ],
      reviewer: [verdicts(false, false, true), verdicts(true), verdicts(true, true, false, false)],
      translator: [{ claims: [], facts: [] }],
    });
    expect(fakes.writer.requests).toHaveLength(4);
    expect(fakes.reviewer.requests).toHaveLength(3);
    // Para la evaluación (F-22): 3 de «La obra» (la de F9 ya no llega), 1 de «Cómo es» y 4 de la
    // nueva «La obra»; el repaso quita 2 y 2.
    expect(job.stats).toEqual({ reviewed: 8, removed: 4, invalidResponses: 0, rewritten: 1 });
    expect(result).toMatchObject({
      outcome: "DONE",
      // La traducción no trae todos los textos: se entrega sin catalán.
      ca: null,
      models: { translator: null },
      es: {
        about: {
          paragraphs: [
            {
              claims: [{ text: "Se estrenó en Viena en 1808." }, { text: "Fue un éxito enorme." }],
            },
          ],
        },
      },
    });
  });

  it("una respuesta que no cumple el esquema se pide hasta 3 veces; después la ficha falla", async () => {
    const invalid = { otra: "cosa" };
    const recovered = await generate({
      writer: [invalid, invalid, ABOUT, OVERVIEW, { facts: [] }],
      reviewer: [verdicts(true, true, true), verdicts(true)],
      translator: [invalid, invalid, invalid],
    });
    expect(recovered.result).toMatchObject({ outcome: "DONE", ca: null });
    expect(recovered.job.stats.invalidResponses).toBe(5);

    const failed = await generate({
      writer: [invalid, invalid, invalid],
      reviewer: [],
      translator: [],
    });
    expect(failed.result).toEqual({ outcome: "FAILED", reason: "WRITER_INVALID_RESPONSE" });

    const unreviewed = await generate({
      writer: [ABOUT, OVERVIEW, { facts: [] }],
      reviewer: [invalid, invalid, invalid],
      translator: [],
    });
    expect(unreviewed.result).toEqual({ outcome: "FAILED", reason: "REVIEWER_INVALID_RESPONSE" });
  });

  it("sin veredicto cuenta como sin respaldo; si no queda nada, la ficha ha fallado", async () => {
    const { result } = await generate({
      writer: [ABOUT, OVERVIEW, { facts: [] }, ABOUT, OVERVIEW],
      reviewer: [{ verdicts: [] }, verdicts(false), { verdicts: [] }, { verdicts: [] }],
      translator: [],
    });
    expect(result).toEqual({ outcome: "FAILED", reason: "NO_SUPPORTED_CLAIMS" });
  });

  it("con varias fichas, cada modelo las hace todas antes de pasar al siguiente", async () => {
    const order: string[] = [];
    const fakes = llms({
      writer: [ABOUT, OVERVIEW, { facts: [] }, ABOUT, OVERVIEW, { facts: [] }],
      reviewer: [
        verdicts(true, true, true),
        verdicts(true),
        verdicts(true, true, true),
        verdicts(true),
      ],
      translator: [new LlmUnavailableError("NETWORK"), new LlmUnavailableError("NETWORK")],
    });
    for (const [role, fake] of Object.entries(fakes)) {
      const generate = fake.generate.bind(fake);
      fake.generate = async (request) => {
        order.push(role);
        return generate(request);
      };
    }
    const jobs = [newJob("r1", context()), newJob("r2", context())];
    // Ollama caído no se trata como una ficha fallida: se para la sesión.
    await expect(runPipeline(jobs, fakes)).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(order.join(" ")).toBe(
      "writer writer writer writer writer writer reviewer reviewer reviewer reviewer translator",
    );
  });

  it("el análisis completo todavía no se genera: falla sin llamar a ningún modelo", async () => {
    const { result, fakes } = await generate(
      { writer: [], reviewer: [], translator: [] },
      context({ depth: "FULL" }),
    );
    expect(result).toEqual({ outcome: "FAILED", reason: "FULL_ANALYSIS_NOT_SUPPORTED" });
    expect(fakes.writer.requests).toHaveLength(0);
  });
});
