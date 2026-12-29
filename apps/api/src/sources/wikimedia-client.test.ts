import { describe, expect, it, vi } from "vitest";
import { CatalogHttpError } from "../catalog/polite-http.js";
import { WikimediaClient } from "./wikimedia-client.js";

/*
 * Respuestas con la forma real de la API de Wikidata (wbgetentities) y de Wikipedia (TextExtracts,
 * formatversion=2), consultada el 2026-12-29. Los textos son inventados.
 */

const CONTACT = "https://github.com/uoyea/app-musica-clasica";

const itemValue = (id: string) => ({
  value: { "entity-type": "item", "numeric-id": Number(id.slice(1)), id },
  type: "wikibase-entityid",
});

const ENTITIES = {
  entities: {
    Q12714023: {
      type: "item",
      id: "Q12714023",
      labels: { en: { language: "en", value: "Cello Suite No. 1 in G major" } },
      sitelinks: {
        enwiki: { site: "enwiki", title: "Cello Suite No. 1 (Bach)", badges: [] },
        eswiki: { site: "eswiki", title: "Suite para violonchelo n.º 1", badges: [] },
      },
      claims: {
        P86: [
          {
            mainsnak: {
              snaktype: "value",
              property: "P86",
              datavalue: itemValue("Q1339"),
              datatype: "wikibase-item",
            },
            rank: "normal",
          },
        ],
        P528: [
          {
            mainsnak: {
              snaktype: "value",
              property: "P528",
              datavalue: { value: "1007", type: "string" },
              datatype: "string",
            },
            qualifiers: {
              P972: [
                {
                  snaktype: "value",
                  property: "P972",
                  datavalue: itemValue("Q214203"),
                  datatype: "wikibase-item",
                },
              ],
            },
            rank: "normal",
          },
        ],
      },
    },
    Q404: { id: "Q404", missing: "" },
  },
  success: 1,
};

function page(extra: Record<string, unknown> = {}) {
  return {
    batchcomplete: true,
    query: {
      pages: [
        {
          pageid: 229194,
          ns: 0,
          title: "Cello Suite No. 1 (Bach)",
          pageprops: { "wikibase-shortdesc": "Suite", wikibase_item: "Q12714023" },
          contentmodel: "wikitext",
          lastrevid: 1383024308,
          fullurl: "https://en.wikipedia.org/wiki/Cello_Suite_No._1_(Bach)",
          canonicalurl: "https://en.wikipedia.org/wiki/Cello_Suite_No._1_(Bach)",
          revisions: [{ revid: 1383024308, parentid: 1382351315 }],
          extract: "La primera suite.\n\n== Historia ==\nSe compuso en Köthen.",
          ...extra,
        },
      ],
    },
  };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function client(
  respond: (url: URL) => Response | Promise<Response>,
  sleep = vi.fn(async () => undefined),
) {
  const fetchMock = vi.fn<typeof fetch>(async (input) => respond(new URL(String(input))));
  return {
    fetchMock,
    sleep,
    wikimedia: new WikimediaClient({ contact: CONTACT, fetch: fetchMock, sleep }),
  };
}

describe("WikimediaClient", () => {
  describe("getEntities", () => {
    it("pide a Wikidata los enlaces de los cuatro idiomas, el compositor y los catálogos", async () => {
      const { fetchMock, wikimedia } = client(() => json(ENTITIES));
      const entities = await wikimedia.getEntities(["Q12714023", "Q404"]);

      const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
      expect(url.origin).toBe("https://www.wikidata.org");
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        action: "wbgetentities",
        ids: "Q12714023|Q404",
        props: "labels|sitelinks|claims",
        languages: "en",
        sitefilter: "eswiki|cawiki|enwiki|dewiki",
        format: "json",
        formatversion: "2",
      });
      expect(entities.get("Q12714023")).toEqual({
        id: "Q12714023",
        labelEn: "Cello Suite No. 1 in G major",
        sitelinks: { en: "Cello Suite No. 1 (Bach)", es: "Suite para violonchelo n.º 1" },
        composers: ["Q1339"],
        codes: new Map([["Q214203", new Set(["1007"])]]),
      });
      expect(entities.has("Q404")).toBe(false);
    });

    it("se identifica con el nombre de la app y el contacto, como pide Wikimedia", async () => {
      const { fetchMock, wikimedia } = client(() => json(ENTITIES));
      await wikimedia.getEntities(["Q12714023"]);
      const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
      expect(headers.get("user-agent")).toContain(CONTACT);
    });
  });

  describe("getArticle", () => {
    it("pide el texto plano por secciones, la versión, la entidad y la dirección", async () => {
      const { fetchMock, wikimedia } = client(() => json(page()));
      const article = await wikimedia.getArticle("en", "Cello Suite No. 1 (Bach)");

      const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
      expect(url.origin).toBe("https://en.wikipedia.org");
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        action: "query",
        prop: "extracts|revisions|pageprops|info",
        explaintext: "1",
        exsectionformat: "wiki",
        rvprop: "ids",
        inprop: "url",
        redirects: "1",
        titles: "Cello Suite No. 1 (Bach)",
        format: "json",
        formatversion: "2",
      });
      expect(article).toEqual({
        language: "en",
        title: "Cello Suite No. 1 (Bach)",
        url: "https://en.wikipedia.org/wiki/Cello_Suite_No._1_(Bach)",
        revisionId: "1383024308",
        wikibaseItem: "Q12714023",
        disambiguation: false,
        text: "La primera suite.\n\n== Historia ==\nSe compuso en Köthen.",
      });
    });

    it("marca las páginas de desambiguación", async () => {
      const { wikimedia } = client(() =>
        json(page({ pageprops: { disambiguation: "", wikibase_item: "Q48397" } })),
      );
      expect((await wikimedia.getArticle("en", "Mercury"))?.disambiguation).toBe(true);
    });

    it("una página que no existe es null", async () => {
      const { wikimedia } = client(() =>
        json({ query: { pages: [{ ns: 0, title: "Nada", missing: true }] } }),
      );
      expect(await wikimedia.getArticle("es", "Nada")).toBeNull();
    });

    it("solo habla con las cuatro Wikipedias", async () => {
      const { wikimedia } = client(() => json(page()));
      await expect(wikimedia.getArticle("fr" as "en", "x")).rejects.toThrow();
    });
  });

  describe("searchArticles", () => {
    it("busca en la Wikipedia en inglés y devuelve la entidad de cada resultado", async () => {
      const { fetchMock, wikimedia } = client(() =>
        json({
          query: {
            pages: [
              {
                pageid: 2,
                ns: 0,
                title: "B",
                index: 2,
                pageprops: { wikibase_item: "Q2", disambiguation: "" },
              },
              { pageid: 1, ns: 0, title: "A", index: 1, pageprops: { wikibase_item: "Q1" } },
              { pageid: 3, ns: 0, title: "C", index: 3 },
            ],
          },
        }),
      );
      const results = await wikimedia.searchArticles("Cello Suite No. 1 Bach");

      const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
      expect(url.origin).toBe("https://en.wikipedia.org");
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        generator: "search",
        gsrsearch: "Cello Suite No. 1 Bach",
        gsrlimit: "5",
        prop: "pageprops",
      });
      expect(results).toEqual([
        { title: "A", wikibaseItem: "Q1", disambiguation: false },
        { title: "B", wikibaseItem: "Q2", disambiguation: true },
        { title: "C", wikibaseItem: null, disambiguation: false },
      ]);
    });

    it("sin resultados, una lista vacía", async () => {
      const { wikimedia } = client(() => json({ batchcomplete: true }));
      expect(await wikimedia.searchArticles("nada")).toEqual([]);
    });
  });

  describe("fallos", () => {
    it("reintenta 2 veces y respeta la espera que piden", async () => {
      let calls = 0;
      const { sleep, wikimedia } = client(() =>
        ++calls < 3 ? json({}, 503, { "retry-after": "3" }) : json(ENTITIES),
      );
      await wikimedia.getEntities(["Q12714023"]);
      expect(calls).toBe(3);
      expect(sleep).toHaveBeenCalledWith(3000);
    });

    it("tras 2 reintentos, falla", async () => {
      let calls = 0;
      const { wikimedia } = client(() => {
        calls++;
        return json({}, 503);
      });
      await expect(wikimedia.getEntities(["Q1"])).rejects.toThrow(CatalogHttpError);
      expect(calls).toBe(3);
    });

    it("una respuesta de más de 5 MB se corta y es un fallo", async () => {
      const big = "x".repeat(5 * 1024 * 1024 + 1);
      const { wikimedia } = client(() => new Response(big));
      await expect(wikimedia.getArticle("en", "Grande")).rejects.toThrow("demasiado grande");
    });

    it("una respuesta con otra forma es un fallo, no un artículo vacío", async () => {
      const { wikimedia } = client(() => json({ query: { pages: "no" } }));
      await expect(wikimedia.getArticle("en", "x")).rejects.toThrow(CatalogHttpError);
    });
  });
});
