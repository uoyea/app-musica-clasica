import { describe, expect, it, vi } from "vitest";
import { CatalogHttpError, CatalogTooLargeError, PoliteHttp } from "./polite-http.js";

/** Un reloj falso: `sleep` adelanta el tiempo en vez de esperar. */
function fakeClock() {
  let time = 0;
  const waits: number[] = [];
  return {
    now: () => time,
    sleep: async (ms: number) => {
      waits.push(ms);
      time += ms;
    },
    waits,
  };
}

function client(responses: Array<Response | Error>, options: { minIntervalMs?: number } = {}) {
  const clock = fakeClock();
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    const next = responses.shift();
    if (next === undefined) throw new Error("Sin más respuestas");
    if (next instanceof Error) throw next;
    return next;
  });
  const http = new PoliteHttp({
    userAgent: "pruebas/1.0 (https://example.test)",
    allowedHosts: ["api.example.test"],
    minIntervalMs: options.minIntervalMs ?? 0,
    fetch,
    sleep: clock.sleep,
    now: clock.now,
  });
  return { http, fetch, clock };
}

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), init);
const url = new URL("https://api.example.test/datos");

describe("peticiones a las fuentes del catálogo", () => {
  it("se identifica con el User-Agent y no sigue redirecciones", async () => {
    const { http, fetch } = client([json({ ok: true })]);
    expect(await http.getJson(url)).toEqual({ ok: true });
    const init = fetch.mock.calls[0]![1]!;
    expect(init.headers).toMatchObject({ "User-Agent": "pruebas/1.0 (https://example.test)" });
    expect(init.redirect).toBe("error");
  });

  it("espera entre una petición y la siguiente", async () => {
    const { http, clock } = client([json(1), json(2)], { minIntervalMs: 1000 });
    await http.getJson(url);
    await http.getJson(url);
    expect(clock.waits).toEqual([1000]);
  });

  it("si piden esperar, espera lo que dice Retry-After y lo vuelve a intentar", async () => {
    const { http, clock, fetch } = client([
      new Response("", { status: 429, headers: { "Retry-After": "7" } }),
      json({ ok: true }),
    ]);
    expect(await http.getJson(url)).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(clock.waits).toEqual([7000]);
  });

  it("no espera más de dos minutos aunque lo pidan", async () => {
    const { http, clock } = client([
      new Response("", { status: 503, headers: { "Retry-After": "3600" } }),
      json(1),
    ]);
    await http.getJson(url);
    expect(clock.waits).toEqual([120_000]);
  });

  it("tras fallar la red, espera cada vez más; al final se rinde con un error", async () => {
    const { http, clock } = client([
      new Error("sin red"),
      new Error("sin red"),
      new Error("sin red"),
      new Error("sin red"),
    ]);
    await expect(http.getJson(url)).rejects.toThrow(CatalogHttpError);
    expect(clock.waits).toEqual([1000, 2000, 4000]);
  });

  it("un 404 no se reintenta", async () => {
    const { http, fetch } = client([new Response("", { status: 404 })]);
    await expect(http.getJson(url)).rejects.toMatchObject({ status: 404 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["otro servidor", "https://otro.example.test/x"],
    ["http sin cifrar", "http://api.example.test/x"],
  ])("no se conecta a %s", async (_case, address) => {
    const { http, fetch } = client([json(1)]);
    await expect(http.getJson(new URL(address))).rejects.toThrow("Dirección no permitida");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("corta una descarga que pasa del límite", async () => {
    const { http } = client([new Response(new Uint8Array(2000))]);
    await expect(http.getBytes(url, 1000)).rejects.toThrow(CatalogTooLargeError);
  });

  it("rechaza sin descargarla una respuesta que anuncia un tamaño mayor que el límite", async () => {
    const { http } = client([
      new Response(new Uint8Array(10), { headers: { "Content-Length": "5000" } }),
    ]);
    await expect(http.getBytes(url, 1000)).rejects.toThrow(CatalogTooLargeError);
  });

  it("devuelve los bytes y su tipo", async () => {
    const { http } = client([
      new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "image/png" } }),
    ]);
    const result = await http.getBytes(url, 1000);
    expect([...result.bytes]).toEqual([1, 2, 3]);
    expect(result.contentType).toBe("image/png");
  });

  it("una respuesta que no es JSON da un error claro", async () => {
    const { http } = client([new Response("<html>")]);
    await expect(http.getJson(url)).rejects.toThrow("no es JSON");
  });
});
