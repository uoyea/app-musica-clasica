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
    // El estreno sale en tres búsquedas; «Legado» no encuentra nada.
    fragments: {
      origin: [premiere, fragment(LIFE, "Beethoven vivía en Viena.", { owner: "COMPOSER" })],
      premiere: [premiere],
      legacy: [],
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

// Referencias: F1 es el estreno (en tres búsquedas), F2 la vida del compositor y F3 la forma.
const ORIGIN = {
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
const PREMIERE_PART = {
  paragraphs: [{ claims: [claim("El estreno fue en diciembre.", ["F1"])] }],
  deeper: [],
};
const OVERVIEW = {
  paragraphs: [{ claims: [claim("Tiene cuatro movimientos.", ["F3"])] }],
  deeper: [],
};
const FACTS = {
  facts: [
    { kind: "DURATION", value: "unos 33 minutos", source: "F1", quote: "Dura unos 33 minutos." },
    // Ya está verificado en Wikidata: se ignora.
    { kind: "YEAR", value: "1808", source: "F1", quote: "1808" },
    // No es un dato, aunque cite el fragmento: se ignora.
    { kind: "INSTRUMENTS", value: "No disponible", source: "F1", quote: "Dura unos 33 minutos." },
  ],
};
/** Lo que redacta el modelo para una ficha, en orden: dos apartados, «Cómo es» y los datos. */
const WRITTEN = [ORIGIN, PREMIERE_PART, OVERVIEW, FACTS];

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

const text = (value: string, fragmentId: string) => ({ text: value, fragmentIds: [fragmentId] });

describe("referencias escritas en el texto", () => {
  it("se quitan: el lector no sabe qué es F1", () => {
    expect(withoutRefs("Se estrenó en 1808 (F1). Gustó poco (F1, F2).")).toBe(
      "Se estrenó en 1808. Gustó poco.",
    );
    expect(withoutRefs("La fuente F1 dice algo.")).toBe("La fuente F1 dice algo.");
  });
});

describe("cadena de una ficha (F-03, F-22 y fichas extensas)", () => {
  it("redacta cada apartado con sus fragmentos, repasa, traduce y entrega", async () => {
    const { result, fakes } = await generate({
      writer: WRITTEN,
      // «Origen y composición»: la afirmación con una referencia inventada ya no llega al repaso.
      reviewer: [verdicts(true, false, true), verdicts(true), verdicts(true)],
      translator: [
        {
          claims: [
            { id: "C1", text: "Es va estrenar a Viena el 1808." },
            { id: "C2", text: "Beethoven vivia a Viena." },
            { id: "C3", text: "L'estrena va ser al desembre." },
            { id: "C4", text: "Té quatre moviments." },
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
          parts: [
            {
              part: "ORIGIN",
              paragraphs: [
                { claims: [text("Se estrenó en Viena en 1808.", PREMIERE)] },
                { claims: [text("Beethoven vivía en Viena.", LIFE)] },
              ],
              deeper: [],
            },
            {
              part: "PREMIERE",
              paragraphs: [{ claims: [text("El estreno fue en diciembre.", PREMIERE)] }],
              deeper: [],
            },
          ],
        },
        overview: {
          paragraphs: [{ claims: [text("Tiene cuatro movimientos.", FORM)] }],
          deeper: [],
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
          parts: [
            {
              part: "ORIGIN",
              paragraphs: [
                { claims: [text("Es va estrenar a Viena el 1808.", PREMIERE)] },
                { claims: [text("Beethoven vivia a Viena.", LIFE)] },
              ],
              deeper: [],
            },
            {
              part: "PREMIERE",
              paragraphs: [{ claims: [text("L'estrena va ser al desembre.", PREMIERE)] }],
              deeper: [],
            },
          ],
        },
        overview: {
          paragraphs: [{ claims: [text("Té quatre moviments.", FORM)] }],
          deeper: [],
        },
        analysis: null,
        facts: [{ kind: "DURATION", value: "uns 33 minuts" }],
      },
    });
    // «Legado» no tiene fragmentos: no se le pide nada al modelo.
    expect(fakes.writer.requests).toHaveLength(4);
    // Cada llamada lleva solo los fragmentos de su búsqueda, y el estreno es F1 en todas.
    const [origin, premiere, overview] = fakes.writer.requests;
    expect(origin!.prompt).toContain("Beethoven vivía en Viena.");
    expect(premiere!.prompt).not.toContain("Beethoven vivía en Viena.");
    expect(premiere!.prompt).toContain('"F1"');
    expect(overview!.prompt).toContain('"F3"');
    // Las fuentes van como datos, nunca en las instrucciones.
    expect(origin!.system).not.toContain("22 de diciembre");
    expect(origin!.prompt).toContain("Se estrenó el 22 de diciembre de 1808");
    // El repaso recibe cada afirmación con el texto de lo que cita.
    expect(fakes.reviewer.requests[0]!.prompt).toContain("Beethoven vivía en Viena.");
  });

  it("si el repaso le quita más de la mitad a un apartado, se redacta otra vez solo ese", async () => {
    const rewritten = {
      paragraphs: [
        ORIGIN.paragraphs[0]!,
        { claims: [claim("Se estrenó en 1808.", ["F1"]), claim("Gustó.", ["F2"])] },
      ],
      deeper: [],
    };
    const { result, fakes, job } = await generate({
      writer: [...WRITTEN, rewritten],
      reviewer: [
        verdicts(false, false, true),
        verdicts(true),
        verdicts(true),
        verdicts(true, true, false, false),
      ],
      translator: [{ claims: [], facts: [] }],
    });
    expect(fakes.writer.requests).toHaveLength(5);
    expect(fakes.writer.requests[4]!.system).toBe(fakes.writer.requests[0]!.system);
    expect(fakes.reviewer.requests).toHaveLength(4);
    // 3 de «Origen», 1 de «Estreno», 1 de «Cómo es» y 4 del nuevo «Origen»; el repaso quita 2 y 2.
    expect(job.stats).toEqual({
      reviewed: 9,
      removed: 4,
      copied: 0,
      invalidResponses: 0,
      rewritten: 1,
    });
    expect(result).toMatchObject({
      outcome: "DONE",
      // La traducción no trae todos los textos: se entrega sin catalán.
      ca: null,
      models: { translator: null },
      es: {
        about: {
          parts: [
            {
              part: "ORIGIN",
              paragraphs: [
                {
                  claims: [
                    { text: "Se estrenó en Viena en 1808." },
                    { text: "Fue un éxito enorme." },
                  ],
                },
              ],
            },
            { part: "PREMIERE" },
          ],
        },
      },
    });
  });

  it("una afirmación que copia 8 palabras de su fragmento se quita antes del repaso", async () => {
    const copy = claim("Se estrenó el 22 de diciembre de 1808 en Viena.", ["F1"]);
    const { result, fakes, job } = await generate({
      writer: [
        {
          paragraphs: [{ claims: [copy, claim("Beethoven vivía en Viena.", ["F2"])] }],
          deeper: [],
        },
        // Solo copia: el apartado se queda vacío sin repasarlo y se redacta otra vez.
        { paragraphs: [{ claims: [copy] }], deeper: [] },
        OVERVIEW,
        FACTS,
        PREMIERE_PART,
      ],
      reviewer: [verdicts(true), verdicts(true), verdicts(true)],
      translator: [{ claims: [], facts: [] }],
    });
    expect(fakes.reviewer.requests).toHaveLength(3);
    expect(fakes.reviewer.requests[0]!.prompt).not.toContain("22 de diciembre");
    expect(job.stats).toMatchObject({ copied: 2, reviewed: 5, removed: 0, rewritten: 1 });
    expect(result).toMatchObject({
      outcome: "DONE",
      es: {
        about: {
          parts: [
            { part: "ORIGIN", paragraphs: [{ claims: [{ text: "Beethoven vivía en Viena." }] }] },
            {
              part: "PREMIERE",
              paragraphs: [{ claims: [{ text: "El estreno fue en diciembre." }] }],
            },
          ],
        },
      },
    });
  });

  it("una respuesta que no cumple el esquema se pide hasta 3 veces; después la ficha falla", async () => {
    const invalid = { otra: "cosa" };
    const recovered = await generate({
      writer: [invalid, invalid, ...WRITTEN],
      reviewer: [verdicts(true, true, true), verdicts(true), verdicts(true)],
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
      writer: WRITTEN,
      reviewer: [invalid, invalid, invalid],
      translator: [],
    });
    expect(unreviewed.result).toEqual({ outcome: "FAILED", reason: "REVIEWER_INVALID_RESPONSE" });
  });

  it("un dato o una traducción con un id mal escrito se quita solo; el resto de la respuesta vale", async () => {
    // Como lo que hizo gemma4:12b en la evaluación del 2026-12-30: juntar dos referencias o
    // rellenar con «No disponible» lo que no encuentra.
    const facts = {
      facts: [
        { kind: "KEY", value: "do menor", source: "F1, F2", quote: "Se estrenó el 22" },
        { kind: "INSTRUMENTS", value: "orquesta", source: "No disponible", quote: "No disponible" },
        FACTS.facts[0]!,
      ],
    };
    const { result, job } = await generate({
      writer: [ORIGIN, PREMIERE_PART, OVERVIEW, facts],
      reviewer: [verdicts(true, true, true), verdicts(true), verdicts(true)],
      translator: [
        {
          claims: [
            { id: "C1", text: "Es va estrenar a Viena el 1808." },
            { id: "C2", text: "Va ser un gran èxit." },
            { id: "C3", text: "Beethoven vivia a Viena." },
            { id: "C4, C5", text: "Text repetit." },
            { id: "C4", text: "L'estrena va ser al desembre." },
            { id: "C5", text: "Té quatre moviments." },
          ],
          facts: [{ id: "D1", value: "uns 33 minuts" }],
        },
      ],
    });
    expect(job.stats.invalidResponses).toBe(0);
    expect(result).toMatchObject({
      outcome: "DONE",
      es: { facts: [{ kind: "DURATION", value: "unos 33 minutos" }] },
      ca: { facts: [{ kind: "DURATION", value: "uns 33 minuts" }] },
    });
  });

  it("si la búsqueda de los datos que faltan no sale, la ficha se entrega sin ellos", async () => {
    const invalid = { otra: "cosa" };
    const { result, job } = await generate({
      writer: [ORIGIN, PREMIERE_PART, OVERVIEW, invalid, invalid, invalid],
      reviewer: [verdicts(true, true, true), verdicts(true), verdicts(true)],
      translator: [
        {
          claims: [
            { id: "C1", text: "Es va estrenar a Viena el 1808." },
            { id: "C2", text: "Va ser un gran èxit." },
            { id: "C3", text: "Beethoven vivia a Viena." },
            { id: "C4", text: "L'estrena va ser al desembre." },
            { id: "C5", text: "Té quatre moviments." },
          ],
          facts: [],
        },
      ],
    });
    expect(job.stats.invalidResponses).toBe(3);
    expect(result).toMatchObject({ outcome: "DONE", es: { facts: [] }, ca: { facts: [] } });
  });

  it("sin veredicto cuenta como sin respaldo; si no queda nada, la ficha ha fallado", async () => {
    const { result } = await generate({
      writer: [...WRITTEN, ORIGIN, PREMIERE_PART, OVERVIEW],
      reviewer: [
        { verdicts: [] },
        { verdicts: [] },
        verdicts(false),
        { verdicts: [] },
        { verdicts: [] },
        { verdicts: [] },
      ],
      translator: [],
    });
    expect(result).toEqual({ outcome: "FAILED", reason: "NO_SUPPORTED_CLAIMS" });
  });

  it("con varias fichas, cada modelo las hace todas antes de pasar al siguiente", async () => {
    const order: string[] = [];
    const fakes = llms({
      writer: [...WRITTEN, ...WRITTEN],
      reviewer: [
        verdicts(true, true, true),
        verdicts(true),
        verdicts(true),
        verdicts(true, true, true),
        verdicts(true),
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
      [...Array(8).fill("writer"), ...Array(6).fill("reviewer"), "translator"].join(" "),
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
