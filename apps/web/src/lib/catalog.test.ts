import type { WorkDetail } from "@music/schemas";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getWork } from "./catalog";

const WORK: WorkDetail = {
  code: "abc12",
  title: "Sinfonía n.º 41",
  originalTitle: null,
  composer: { code: "cmp01", name: "Wolfgang Amadeus Mozart", slug: "wolfgang-amadeus-mozart" },
  genre: "ORCHESTRAL",
  isFeatured: true,
  hasSheet: false,
  slugs: { es: "mozart-sinfonia-41", ca: "mozart-simfonia-41" },
  subtitle: null,
  sheetStatus: "NONE",
  facts: [],
  movements: [],
  sources: [],
  sheet: null,
};
/** Lo que respondía la API antes de la página de la ficha: sin datos básicos ni ficha. */
const OLD = Object.fromEntries(
  Object.entries(WORK).filter(([key]) => !["facts", "movements", "sources", "sheet"].includes(key)),
);

const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

afterEach(() => vi.unstubAllGlobals());

describe("obra desde el servidor de Next", () => {
  it("usa la respuesta guardada si cumple el esquema", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(WORK));
    vi.stubGlobal("fetch", fetch);
    expect(await getWork("abc12", "es")).toEqual(WORK);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("si la guardada es de una versión anterior de la API, la pide otra vez sin caché", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(reply(OLD)).mockResolvedValueOnce(reply(WORK));
    vi.stubGlobal("fetch", fetch);
    expect(await getWork("abc12", "es")).toEqual(WORK);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1]![1]).toMatchObject({ cache: "no-store" });
  });

  it("si tampoco la nueva cumple el esquema, falla", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => reply(OLD)),
    );
    await expect(getWork("abc12", "es")).rejects.toThrow();
  });
});
