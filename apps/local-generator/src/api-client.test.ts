import { describe, expect, it, vi } from "vitest";
import {
  ApiRejectedError,
  ApiUnavailableError,
  HttpGeneratorApi,
  ReservationExpiredError,
} from "./api-client.js";

const TOKEN = `gen_${"b".repeat(43)}`;
const ID = "01890a5d-ac96-774b-bcce-b302099a8057";

function api(...responses: (Response | Error)[]) {
  const fetchMock = vi.fn(async () => {
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next!;
  });
  return {
    client: new HttpGeneratorApi({
      baseUrl: "http://localhost:3001",
      token: TOKEN,
      fetch: fetchMock as unknown as typeof fetch,
    }),
    calls: () => fetchMock.mock.calls as unknown as [string, RequestInit][],
  };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("cliente de la API del generador (F-22)", () => {
  it("reserva con el token y valida la respuesta", async () => {
    const reservedUntil = "2026-12-30T10:10:00.000Z";
    const { client, calls } = api(
      json({ items: [{ id: ID, subject: { type: "WORK", code: "abc12" }, reservedUntil }] }),
    );
    expect(await client.reserve(3)).toEqual([
      { id: ID, subject: { type: "WORK", code: "abc12" }, reservedUntil },
    ]);
    const [url, init] = calls()[0]!;
    expect(url).toBe("http://localhost:3001/api/generator/reservations");
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"max":3}');
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("libera y renueva sin cuerpo; una reserva caducada es un error propio", async () => {
    const { client, calls } = api(
      new Response(null, { status: 204 }),
      json({ code: "RESERVATION_EXPIRED" }, 409),
    );
    await client.release(ID);
    expect(calls()[0]![0]).toBe(`http://localhost:3001/api/generator/reservations/${ID}`);
    expect(calls()[0]![1].method).toBe("DELETE");
    await expect(client.renew(ID)).rejects.toBeInstanceOf(ReservationExpiredError);
  });

  it("separa lo que se arregla esperando de lo que no, sin enseñar el token", async () => {
    const { client } = api(
      new TypeError(`fetch failed: Bearer ${TOKEN}`),
      json({ code: "SOURCES_UNAVAILABLE" }, 503),
      json({ code: "UNAUTHORIZED" }, 401),
    );
    const network = (await client.reserve(1).catch((error: unknown) => error)) as Error;
    expect(network).toBeInstanceOf(ApiUnavailableError);
    expect(network.message).not.toContain(TOKEN);
    await expect(client.context(ID)).rejects.toBeInstanceOf(ApiUnavailableError);
    await expect(client.reserve(1)).rejects.toEqual(new ApiRejectedError(401, "UNAUTHORIZED"));
  });

  it("no pone en la ruta un id que no es de una reserva", async () => {
    const { client, calls } = api();
    await expect(client.release("../../admin")).rejects.toThrow("Id de reserva");
    expect(calls()).toHaveLength(0);
  });

  it("pide el contexto de evaluación por el id de Wikidata, sin reservar", async () => {
    const context = {
      depth: "STANDARD",
      work: {
        code: "rr40m",
        title: "The Four Seasons",
        titleEs: "Las cuatro estaciones",
        titleCa: "Les quatre estacions",
        genre: "ORCHESTRAL",
        composer: { name: "Antonio Vivaldi", birthYear: 1678, deathYear: 1741 },
      },
      facts: [],
      movements: [],
      sourcesStatus: "OWN_ARTICLE",
      fragments: { origin: [], premiere: [], legacy: [], form: [] },
    };
    const { client, calls } = api(json(context), json({ code: "WORK_NOT_FOUND" }, 404));
    expect(await client.evaluationContext("Q12016")).toEqual(context);
    expect(calls()[0]![0]).toBe("http://localhost:3001/api/generator/works/Q12016/context");
    expect(calls()[0]![1].method).toBe("GET");
    await expect(client.evaluationContext("Q1")).rejects.toMatchObject({
      constructor: ApiRejectedError,
      code: "WORK_NOT_FOUND",
    });
  });

  it("no pone en la ruta un id que no es de Wikidata", async () => {
    const { client, calls } = api();
    await expect(client.evaluationContext("../reservations")).rejects.toThrow("Wikidata");
    expect(calls()).toHaveLength(0);
  });
});
