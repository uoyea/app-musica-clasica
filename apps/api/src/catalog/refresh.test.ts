import { describe, expect, it, vi } from "vitest";
import type {
  ComposerMatch,
  OpenOpusComposer,
  OpenOpusWork,
  PortraitDecision,
} from "./catalog.schemas.js";
import { CatalogHttpError, CatalogTooLargeError } from "./polite-http.js";
import { type RefreshInputs, TooManyDiscardedError, refreshCatalog } from "./refresh.js";
import type { CommonsImage, SparqlRow } from "./sources.js";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const entity = (id: string) => `http://www.wikidata.org/entity/${id}`;
const filePath = (file: string) =>
  `http://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}`;

const bach: OpenOpusComposer = {
  id: "87",
  complete_name: "Johann Sebastian Bach",
  birth: 1685,
  death: 1750,
  epoch: "Baroque",
};
const brandenburg: OpenOpusWork = {
  id: "9411",
  title: "Brandenburg Concerto no. 1 in F major, BWV.1046",
  subtitle: "",
  genre: "Orchestral",
  popular: true,
  recommended: false,
};
const bachMatch: ComposerMatch = {
  openOpusId: "87",
  name: "Johann Sebastian Bach",
  birthYear: 1685,
  deathYear: 1750,
  status: "MATCHED",
  wikidataId: "Q1339",
  candidates: [],
};

interface Person {
  id: string;
  es?: string;
  ca?: string;
  en?: string;
  death?: number;
  image?: string;
}

/** Wikidata de mentira: responde a cada tipo de consulta con las filas de estos datos. */
function fakeSparql(people: Person[], works: SparqlRow[], codes: SparqlRow[] = []) {
  return vi.fn(async (query: string): Promise<SparqlRow[]> => {
    const asked = (id: string) => query.includes(`wd:${id}`);
    if (query.includes("?birth")) {
      return people
        .filter((person) => asked(person.id))
        .map((person) => ({
          item: entity(person.id),
          ...(person.en && { en: person.en }),
          ...(person.es && { es: person.es }),
          ...(person.ca && { ca: person.ca }),
          ...(person.death && { death: `${person.death}-05-01T00:00:00Z` }),
          ...(person.image && { image: filePath(person.image) }),
        }));
    }
    const ofAsked = (rows: SparqlRow[]) =>
      rows.filter((row) => asked(row.composer!.replace(/.*\//, "")));
    if (query.includes("?composer ?en")) return ofAsked(works);
    if (query.includes("?code ?catalog")) return codes;
    return [];
  });
}

const image = (file: string, changes: Partial<CommonsImage> = {}): CommonsImage => ({
  file,
  downloadUrl: `https://upload.wikimedia.org/thumb/${encodeURIComponent(file)}`,
  sourceUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`,
  license: "pd",
  licenseName: "Public domain",
  licenseUrl: undefined,
  artist: "<a href='x'>Elias Gottlob Haussmann</a>",
  ...changes,
});

function inputs(
  options: {
    people?: Person[];
    images?: CommonsImage[];
    download?: (url: string) => Promise<Uint8Array>;
    works?: OpenOpusWork[];
    rejectedWorks?: number;
    decisions?: PortraitDecision[];
    matches?: ComposerMatch[];
    extras?: RefreshInputs["extras"];
  } = {},
) {
  const images = new Map((options.images ?? [image("Bach.png")]).map((item) => [item.file, item]));
  const wikimedia = {
    sparql: fakeSparql(
      options.people ?? [{ id: "Q1339", es: "Johann Sebastian Bach", image: "Bach.png" }],
      [
        {
          item: entity("Q161778"),
          composer: entity("Q1339"),
          es: "Concierto de Brandeburgo n.º 1",
        },
      ],
      [{ item: entity("Q161778"), code: "BWV 1046", catalog: entity("Q214203") }],
    ),
    imageInfo: vi.fn(
      async (files: string[]) => new Map(files.map((file) => [file, images.get(file) ?? null])),
    ),
    download: vi.fn(options.download ?? (async () => PNG)),
  };
  const refresh: RefreshInputs = {
    openOpus: {
      composers: async () => ({ valid: [bach], rejected: [] }),
      works: async () => ({
        valid: options.works ?? [brandenburg],
        rejected: Array.from({ length: options.rejectedWorks ?? 0 }, (_, index) => ({
          item: `Obra rota ${index}`,
          reason: "Falta el título",
        })),
      }),
    },
    wikimedia,
    matches: options.matches ?? [bachMatch],
    extras: options.extras ?? [],
    decisions: options.decisions ?? [],
    now: () => new Date("2026-12-28T10:00:00Z"),
  };
  return { refresh, wikimedia };
}

describe("renovación de la copia", () => {
  it("descarga Open Opus, Wikidata y los retratos, y arma la copia", async () => {
    const { refresh } = inputs({
      images: [
        image("Bach.png", {
          license: "cc-by-sa-4.0",
          licenseName: "CC BY-SA 4.0",
          licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
        }),
      ],
    });
    const result = await refreshCatalog(refresh);

    expect(result.built.copy.composers[0]).toMatchObject({
      wikidataId: "Q1339",
      portrait: {
        file: "Q1339.png",
        commonsFile: "Bach.png",
        author: "Elias Gottlob Haussmann",
        license: "CC_BY_SA",
        licenseName: "CC BY-SA 4.0",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0",
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Bach.png",
        needsReview: false,
      },
    });
    expect(result.built.copy.works[0]).toMatchObject({
      wikidataId: "Q161778",
      titleEs: "Concierto de Brandeburgo n.º 1",
      isFeatured: true,
    });
    expect(result.portraitFiles).toEqual(new Map([["Q1339.png", PNG]]));
    expect(result.built.copy.downloadedAt).toBe("2026-12-28T10:00:00.000Z");
    expect(result.discarded).toEqual([]);
  });

  it.each([
    [
      "una licencia que no permite el uso comercial",
      { license: "cc-by-nc-4.0", licenseName: "CC BY-NC 4.0" },
      "CC BY-NC 4.0",
    ],
    ["una imagen sin licencia", { license: undefined, licenseName: undefined }, "ninguna"],
  ])(
    "un retrato con %s se descarta con su motivo y el compositor entra sin él",
    async (_, changes, shown) => {
      const { refresh, wikimedia } = inputs({ images: [image("Bach.png", changes)] });
      const result = await refreshCatalog(refresh);
      expect(result.portraitsDiscarded).toEqual([
        { item: "Retrato de Q1339 (Bach.png)", reason: expect.stringContaining(shown) },
      ]);
      expect(result.built.copy.composers[0]!.portrait).toBeNull();
      expect(wikimedia.download).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      "no es una imagen",
      async () => new TextEncoder().encode("<html>no</html>"),
      "no es una imagen",
    ],
    [
      "pasa de 1 MB",
      async () => Promise.reject(new CatalogTooLargeError("upload.wikimedia.org")),
      "1 MB",
    ],
    ["ya no existe", async () => Promise.reject(new CatalogHttpError("404", 404)), "404"],
  ])("un archivo que %s se descarta", async (_, download, reason) => {
    const { refresh } = inputs({ download });
    const result = await refreshCatalog(refresh);
    expect(result.portraitsDiscarded[0]!.reason).toContain(reason);
    expect(result.portraitFiles.size).toBe(0);
  });

  it("un retrato que no está en Commons se descarta", async () => {
    const { refresh } = inputs({ images: [] });
    expect((await refreshCatalog(refresh)).portraitsDiscarded[0]!.reason).toBe(
      "No está en Commons",
    );
  });

  it("un fallo de red a mitad para la renovación", async () => {
    const { refresh } = inputs({
      download: async () =>
        Promise.reject(new CatalogHttpError("Sin respuesta de upload.wikimedia.org")),
    });
    await expect(refreshCatalog(refresh)).rejects.toThrow("Sin respuesta");
  });

  it("marca para revisar el dominio público de quien murió en 1900 o después", async () => {
    const { refresh } = inputs({
      extras: [{ wikidataId: "Q7294", name: "Clara Schumann" }],
      people: [
        { id: "Q1339", image: "Bach.png" },
        { id: "Q7294", en: "Clara Schumann", death: 1950, image: "Clara.png" },
      ],
      images: [image("Bach.png"), image("Clara.png")],
    });
    const result = await refreshCatalog(refresh);
    const portraits = result.built.copy.composers.map((composer) => composer.portrait?.needsReview);
    expect(portraits).toEqual([false, true]);
    expect([...result.portraitFiles.keys()]).toEqual(["Q1339.png", "Q7294.png"]);
  });

  it("respeta la lista de retratos: uno quitado no se pide y uno cambiado usa el nuevo archivo", async () => {
    const { refresh, wikimedia } = inputs({
      extras: [{ wikidataId: "Q7294", name: "Clara Schumann" }],
      people: [
        { id: "Q1339", image: "Bach.png" },
        { id: "Q7294", image: "Clara.png" },
      ],
      images: [image("Otro Bach.png")],
      decisions: [
        { wikidataId: "Q1339", action: "REPLACE", file: "Otro Bach.png" },
        { wikidataId: "Q7294", action: "REMOVE" },
      ],
    });
    const result = await refreshCatalog(refresh);
    expect(wikimedia.imageInfo).toHaveBeenCalledWith(["Otro Bach.png"]);
    expect(result.built.copy.composers.map((composer) => composer.portrait?.commonsFile)).toEqual([
      "Otro Bach.png",
      undefined,
    ]);
  });

  it("un compositor que no está en la lista revisada entra sin enlazar, con aviso", async () => {
    const { refresh, wikimedia } = inputs({ matches: [] });
    const result = await refreshCatalog(refresh);
    expect(result.built.copy.composers[0]).toMatchObject({ wikidataId: null, portrait: null });
    expect(result.warnings[0]).toContain("no está en la lista revisada");
    expect(wikimedia.imageInfo).toHaveBeenCalledWith([]);
  });

  it("con más del 1 % de obras descartadas no devuelve nada", async () => {
    const works = Array.from({ length: 98 }, (_, index) => ({
      ...brandenburg,
      id: String(index + 1),
      title: `Obra ${index + 1}`,
    }));
    const { refresh } = inputs({ works, rejectedWorks: 2 });
    await expect(refreshCatalog(refresh)).rejects.toBeInstanceOf(TooManyDiscardedError);
  });

  it("con un 1 % o menos de obras descartadas, sigue", async () => {
    const works = Array.from({ length: 99 }, (_, index) => ({
      ...brandenburg,
      id: String(index + 1),
      title: `Obra ${index + 1}`,
    }));
    const { refresh } = inputs({ works, rejectedWorks: 1 });
    const result = await refreshCatalog(refresh);
    expect(result.built.copy.works).toHaveLength(99);
    expect(result.discarded).toEqual([{ item: "Obra rota 0", reason: "Falta el título" }]);
  });
});
