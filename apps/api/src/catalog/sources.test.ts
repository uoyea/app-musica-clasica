import { describe, expect, it, vi } from "vitest";
import {
  OpenOpusClient,
  WikimediaClient,
  entityId,
  sparqlString,
  userAgent,
  wikidataYear,
} from "./sources.js";

/** Un fetch falso que responde según la ruta y recuerda las direcciones pedidas. */
function fakeFetch(routes: Record<string, unknown>) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    const body = routes[url.pathname];
    if (body === undefined) return new Response("", { status: 404 });
    return new Response(JSON.stringify(body));
  });
}

const ok = { success: "true" };

describe("fuentes del catálogo", () => {
  it("el User-Agent lleva el contacto", () => {
    expect(userAgent("https://github.com/uoyea/app-musica-clasica")).toBe(
      "app-musica-clasica-catalog/1.0 (https://github.com/uoyea/app-musica-clasica)",
    );
  });

  describe("Open Opus", () => {
    it("devuelve los compositores válidos y los descartados con su motivo", async () => {
      const fetch = fakeFetch({
        "/composer/list/name/all.json": {
          status: ok,
          composers: [
            {
              id: "87",
              complete_name: "Johann Sebastian Bach",
              birth: "1685-01-01",
              death: "1750-01-01",
              epoch: "Baroque",
            },
            { id: "x", complete_name: "Sin id válido", birth: null, death: null, epoch: "Baroque" },
          ],
        },
      });
      const result = await OpenOpusClient.create("c@example.test", fetch).composers();
      expect(result.valid).toEqual([
        {
          id: "87",
          complete_name: "Johann Sebastian Bach",
          birth: 1685,
          death: 1750,
          epoch: "Baroque",
        },
      ]);
      expect(result.rejected).toEqual([
        { item: "Sin id válido (id x)", reason: expect.stringContaining("Open Opus") },
      ]);
    });

    it("pide las obras de un compositor y comprueba que son suyas", async () => {
      const works = {
        status: ok,
        composer: { id: "87" },
        works: [
          {
            id: "9411",
            title: "Brandenburg Concerto no. 1",
            subtitle: "",
            genre: "Orchestral",
            popular: "0",
            recommended: "1",
          },
        ],
      };
      const client = OpenOpusClient.create(
        "c@example.test",
        fakeFetch({
          "/work/list/composer/87/genre/all.json": works,
          "/work/list/composer/88/genre/all.json": works,
        }),
      );
      expect((await client.works("87")).valid).toHaveLength(1);
      await expect(client.works("88")).rejects.toThrow("otro compositor");
    });

    it("una respuesta sin éxito es un error", async () => {
      const client = OpenOpusClient.create(
        "c@example.test",
        fakeFetch({ "/composer/list/name/all.json": { status: { success: "false" } } }),
      );
      await expect(client.composers()).rejects.toThrow();
    });
  });

  describe("Wikidata", () => {
    it("devuelve cada fila de una consulta con sus valores como texto", async () => {
      const fetch = fakeFetch({
        "/sparql": {
          head: { vars: ["item"] },
          results: {
            bindings: [{ item: { type: "uri", value: "http://www.wikidata.org/entity/Q1339" } }],
          },
        },
      });
      const client = WikimediaClient.create("c@example.test", fetch);
      // Sin esperas entre peticiones en el test.
      expect(await client.sparql("SELECT ?item WHERE {}")).toEqual([
        { item: "http://www.wikidata.org/entity/Q1339" },
      ]);
      const requested = new URL(String(fetch.mock.calls[0]![0]));
      expect(requested.host).toBe("query.wikidata.org");
      expect(requested.searchParams.get("query")).toBe("SELECT ?item WHERE {}");
    });

    it("el buscador devuelve id, nombre y descripción", async () => {
      const fetch = fakeFetch({
        "/w/api.php": {
          search: [{ id: "Q1339", label: "Johann Sebastian Bach", description: "compositor" }],
        },
      });
      const hits = await WikimediaClient.create("c@example.test", fetch).search("Bach");
      expect(hits).toEqual([
        { id: "Q1339", label: "Johann Sebastian Bach", description: "compositor" },
      ]);
      expect(new URL(String(fetch.mock.calls[0]![0])).searchParams.get("action")).toBe(
        "wbsearchentities",
      );
    });
  });

  it("si el buscador responde con un error, lo convierte en una excepción con su motivo", async () => {
    const fetch = fakeFetch({
      "/w/api.php": {
        error: { code: "cirrussearch-too-busy-error", info: "Search is currently too busy." },
      },
    });
    await expect(WikimediaClient.create("c@example.test", fetch).search("Bach")).rejects.toThrow(
      "Search is currently too busy.",
    );
  });

  it("de cada imagen de Commons devuelve dónde bajarla y su licencia, también si cambia el nombre", async () => {
    const fetch = fakeFetch({
      "/w/api.php": {
        query: {
          normalized: [
            { from: "File:Johann_Sebastian_Bach.png", to: "File:Johann Sebastian Bach.png" },
          ],
          pages: {
            "1": {
              title: "File:Johann Sebastian Bach.png",
              imageinfo: [
                {
                  url: "https://upload.wikimedia.org/a/Johann_Sebastian_Bach.png",
                  descriptionurl:
                    "https://commons.wikimedia.org/wiki/File:Johann_Sebastian_Bach.png",
                  thumburl: "https://thumb.wikimedia.org/a/500px-Johann_Sebastian_Bach.png",
                  extmetadata: {
                    License: { value: "pd" },
                    LicenseShortName: { value: "Public domain" },
                    Artist: { value: "<b>Haussmann</b>" },
                  },
                },
              ],
            },
            "-1": { title: "File:No existe.jpg", missing: "" },
          },
        },
      },
    });
    const client = WikimediaClient.create("c@example.test", fetch);
    const info = await client.imageInfo(["Johann_Sebastian_Bach.png", "No existe.jpg"]);
    expect(info.get("Johann_Sebastian_Bach.png")).toEqual({
      file: "Johann_Sebastian_Bach.png",
      downloadUrl: "https://thumb.wikimedia.org/a/500px-Johann_Sebastian_Bach.png",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Johann_Sebastian_Bach.png",
      license: "pd",
      licenseName: "Public domain",
      licenseUrl: undefined,
      artist: "<b>Haussmann</b>",
    });
    expect(info.get("No existe.jpg")).toBeNull();
    const params = new URL(String(fetch.mock.calls[0]![0])).searchParams;
    expect(params.get("iiurlwidth")).toBe("500");
  });

  it("baja un retrato solo de los servidores de Wikimedia", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(new Uint8Array([1, 2])));
    const client = WikimediaClient.create("c@example.test", fetch);
    expect(await client.download("https://upload.wikimedia.org/a.png", 10)).toEqual(
      new Uint8Array([1, 2]),
    );
    await expect(client.download("https://example.com/a.png", 10)).rejects.toThrow("no permitida");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  describe("ayudas", () => {
    it.each([
      ["http://www.wikidata.org/entity/Q1339", "Q1339"],
      ["https://www.wikidata.org/entity/Q5", "Q5"],
      ["http://www.wikidata.org/entity/P18", null],
      ["http://otro.example/entity/Q1", null],
    ])("entityId(%s) = %s", (uri, id) => {
      expect(entityId(uri)).toBe(id);
    });

    it.each([
      ["1685-03-31T00:00:00Z", 1685],
      ["-0500-01-01T00:00:00Z", -500],
      ["t1234", null],
    ])("wikidataYear(%s) = %s", (date, year) => {
      expect(wikidataYear(date)).toBe(year);
    });

    it("escapa comillas y barras dentro de un texto SPARQL", () => {
      expect(sparqlString('a "b" \\ c', "en")).toBe('"a \\"b\\" \\\\ c"@en');
      expect(sparqlString("x")).toBe('"x"');
    });
  });
});
