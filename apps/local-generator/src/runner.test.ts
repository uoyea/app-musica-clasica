import { FakeLlmProvider, type LlmModels, LlmUnavailableError } from "@music/ai";
import type {
  GeneratorContext,
  Reservation,
  SheetResult,
  SheetResultResponse,
} from "@music/schemas";
import { describe, expect, it } from "vitest";
import {
  ApiRejectedError,
  ApiUnavailableError,
  type GeneratorApi,
  ReservationExpiredError,
} from "./api-client.js";
import type { Llms } from "./pipeline.js";
import { Runner } from "./runner.js";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const FRAGMENT = "10000000-0000-4000-8000-000000000001";

const reservation = (n: number): Reservation => ({
  id: id(n),
  subject: { type: "WORK", code: `obra${n}` },
  reservedUntil: "2026-12-30T10:10:00.000Z",
});

const context = (n: number): GeneratorContext => ({
  reservationId: id(n),
  depth: "STANDARD",
  work: {
    code: `obra${n}`,
    title: `Obra ${n}`,
    titleEs: `Obra ${n}`,
    titleCa: `Obra ${n}`,
    genre: null,
    composer: { name: "Compositor", birthYear: null, deathYear: null },
  },
  facts: [],
  movements: [],
  sourcesStatus: "OWN_ARTICLE",
  fragments: {
    origin: [
      {
        id: FRAGMENT,
        type: "TEXTBOOK",
        owner: "WORK",
        language: "es",
        section: "Introducción",
        text: "Es una obra breve.",
        source: {
          title: "Manual",
          url: "https://example.org",
          license: "CC BY-SA 4.0",
          author: null,
          year: null,
        },
      },
    ],
    premiere: [],
    legacy: [],
    form: [],
  },
});

/** Una API en memoria: cola de reservas, contextos y lo que se entrega y libera. */
class FakeApi implements GeneratorApi {
  queue: (Reservation[] | Error)[] = [];
  contexts = new Map<string, GeneratorContext | Error>();
  delivered: { id: string; result: SheetResult }[] = [];
  deliverErrors: Error[] = [];
  released: string[] = [];
  renewed: string[] = [];
  expired = new Set<string>();
  /** Se llama cuando la cola se queda vacía: así el test para el bucle. */
  onEmpty: () => void = () => undefined;

  async reserve(): Promise<Reservation[]> {
    const next = this.queue.shift();
    if (next === undefined) {
      this.onEmpty();
      return [];
    }
    if (next instanceof Error) throw next;
    return next;
  }
  async context(reservationId: string) {
    const found = this.contexts.get(reservationId);
    if (found instanceof Error || found === undefined) throw found ?? new ReservationExpiredError();
    return found;
  }
  async renew(reservationId: string) {
    if (this.expired.has(reservationId)) throw new ReservationExpiredError("RESERVATION_EXPIRED");
    this.renewed.push(reservationId);
  }
  async deliver(reservationId: string, result: SheetResult): Promise<SheetResultResponse> {
    const error = this.deliverErrors.shift();
    if (error) throw error;
    this.delivered.push({ id: reservationId, result });
    return {
      status: "PUBLISHED",
      alreadyDelivered: false,
      discardedClaims: 0,
      discardedFacts: 0,
      translationKept: false,
    };
  }
  async release(reservationId: string) {
    this.released.push(reservationId);
  }
}

const models = (name: string): LlmModels => ({ WRITE: name, LIGHT: name, VISION: name });
const ABOUT = {
  paragraphs: [
    { claims: [{ text: "Es una obra breve.", sources: ["F1"] }] },
    { claims: [{ text: "Es breve.", sources: ["F1"] }] },
  ],
  deeper: [],
};
const VERDICTS = {
  verdicts: [
    { claim: "C1", supported: true },
    { claim: "C2", supported: true },
  ],
};

/** Las respuestas de los modelos para `count` fichas que salen bien. */
function llms(count: number, translator: unknown[] = []): Llms {
  return {
    writer: new FakeLlmProvider(
      Array.from({ length: count }, () => ABOUT),
      { models: models("w") },
    ),
    reviewer: new FakeLlmProvider(
      Array.from({ length: count }, () => VERDICTS),
      { models: models("r") },
    ),
    translator: new FakeLlmProvider(
      translator.length > 0
        ? translator
        : Array.from({ length: count }, () => ({ claims: [], facts: [] })),
      { models: models("t") },
    ),
  };
}

function setup(api: FakeApi, models: Llms) {
  const lines: string[] = [];
  const waits: number[] = [];
  const runner = new Runner({
    api,
    llms: models,
    log: (line) => lines.push(line),
    sleep: async (ms) => {
      waits.push(ms);
    },
  });
  api.onEmpty = () => void runner.stop();
  return { runner, lines, waits };
}

describe("bucle del generador (F-22)", () => {
  it("reserva, genera por tandas, entrega y, sin trabajo, espera hasta que se para", async () => {
    const api = new FakeApi();
    api.queue = [[reservation(1), reservation(2)]];
    api.contexts.set(id(1), context(1)).set(id(2), context(2));
    const { runner, lines } = setup(api, llms(2));
    await runner.run();
    expect(api.delivered.map((entry) => entry.id)).toEqual([id(1), id(2)]);
    expect(api.delivered[0]!.result).toMatchObject({
      outcome: "DONE",
      models: { writer: "w", reviewer: "r" },
    });
    expect(api.released).toEqual([]);
    expect(runner.activeReservations.size).toBe(0);
    expect(lines.join("\n")).toContain("obra1: publicada");
  });

  it("si no puede preparar una obra, sigue con las demás", async () => {
    const api = new FakeApi();
    api.queue = [[reservation(1), reservation(2)]];
    api.contexts.set(
      id(1),
      new ApiUnavailableError("La API respondió SOURCES_UNAVAILABLE (HTTP 503)"),
    );
    api.contexts.set(id(2), context(2));
    const { runner, lines } = setup(api, llms(1));
    await runner.run();
    expect(api.delivered.map((entry) => entry.id)).toEqual([id(2)]);
    expect(lines.join("\n")).toContain("obra1: no se puede preparar ahora");
  });

  it("con la API caída, espera y sigue sin reiniciarse; la entrega se repite", async () => {
    const api = new FakeApi();
    api.queue = [new ApiUnavailableError("La API no responde"), [reservation(1)]];
    api.contexts.set(id(1), context(1));
    api.deliverErrors = [new ApiUnavailableError("La API no responde")];
    const { runner, waits } = setup(api, llms(1));
    await runner.run();
    expect(api.delivered.map((entry) => entry.id)).toEqual([id(1)]);
    // Dos esperas por la API caída y una, al final, sin trabajo.
    expect(waits).toEqual([30_000, 30_000, 60_000]);
  });

  it("con Ollama caído, libera sus reservas y se para", async () => {
    const api = new FakeApi();
    api.queue = [[reservation(1), reservation(2)]];
    api.contexts.set(id(1), context(1)).set(id(2), context(2));
    const broken = llms(0);
    broken.writer = new FakeLlmProvider([new LlmUnavailableError("NETWORK")], {
      models: models("w"),
    });
    const { runner } = setup(api, broken);
    await expect(runner.run()).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(api.released.sort()).toEqual([id(1), id(2)]);
    expect(api.delivered).toEqual([]);
  });

  it("con el token revocado, se para", async () => {
    const api = new FakeApi();
    api.queue = [new ApiRejectedError(401, "UNAUTHORIZED")];
    const { runner } = setup(api, llms(0));
    await expect(runner.run()).rejects.toBeInstanceOf(ApiRejectedError);
  });

  it("al pararlo (Ctrl+C) libera lo que tiene reservado", async () => {
    const api = new FakeApi();
    api.queue = [[reservation(1)]];
    api.contexts.set(id(1), context(1));
    const slow = llms(1);
    let release: () => void = () => undefined;
    const generate = slow.writer.generate.bind(slow.writer);
    slow.writer.generate = async (request) => {
      await new Promise<void>((resolve) => (release = resolve));
      return generate(request);
    };
    const { runner } = setup(api, slow);
    const running = runner.run();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(runner.activeReservations.has(id(1))).toBe(true);
    await runner.stop();
    expect(api.released).toEqual([id(1)]);
    release();
    await running;
    // Parado a mitad, no entrega nada.
    expect(api.delivered).toEqual([]);
  });

  it("renueva lo reservado; una reserva caducada se deja y no se entrega", async () => {
    const api = new FakeApi();
    api.queue = [[reservation(1), reservation(2)]];
    api.contexts.set(id(1), context(1)).set(id(2), context(2));
    api.expired.add(id(2));
    const models = llms(2);
    const { runner, lines } = setup(api, models);
    const generate = models.writer.generate.bind(models.writer);
    let renewed = false;
    models.writer.generate = async (request) => {
      if (!renewed) {
        renewed = true;
        await runner.renewAll();
      }
      return generate(request);
    };
    await runner.run();
    expect(api.renewed).toEqual([id(1)]);
    expect(api.delivered.map((entry) => entry.id)).toEqual([id(1)]);
    expect(lines.join("\n")).toContain("obra2: la reserva caducó");
  });
});
