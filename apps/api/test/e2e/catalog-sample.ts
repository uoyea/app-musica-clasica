import type { CatalogCopy, CopyComposer, CopyWork } from "../../src/catalog/catalog.schemas.ts";

/**
 * Un catálogo pequeño para los tests E2E de la web: siempre el mismo, para que los tests no
 * dependan de la copia real. El retrato de Bach es uno de verdad de la copia del repositorio.
 */
const composer = (openOpusId: string, name: string, changes: Partial<CopyComposer> = {}) =>
  ({
    openOpusId,
    wikidataId: `Q${openOpusId}`,
    name,
    nameEs: name,
    nameCa: name,
    birthYear: 1800,
    deathYear: 1850,
    epoch: "ROMANTIC",
    portrait: null,
    ...changes,
  }) satisfies CopyComposer;

let next = 0;
const work = (composerId: string, es: string, ca: string, changes: Partial<CopyWork> = {}) =>
  ({
    openOpusId: String(++next),
    wikidataId: null,
    composer: { openOpusId: composerId },
    title: es,
    subtitle: null,
    titleEs: es,
    titleEsSource: "RULES",
    titleCa: ca,
    titleCaSource: "RULES",
    genre: "ORCHESTRAL",
    isFeatured: false,
    instrumentation: [],
    ...changes,
  }) satisfies CopyWork;

export const E2E_CATALOG: CatalogCopy = {
  version: 1,
  downloadedAt: "2026-12-28T10:00:00.000Z",
  composers: [
    composer("1", "Gustav Mahler", { birthYear: 1860, deathYear: 1911, epoch: "LATE_ROMANTIC" }),
    composer("2", "Ludwig van Beethoven", { birthYear: 1770, deathYear: 1827 }),
    composer("3", "Johann Sebastian Bach", {
      wikidataId: "Q1339",
      birthYear: 1685,
      deathYear: 1750,
      epoch: "BAROQUE",
      portrait: {
        file: "Q1339.png",
        commonsFile: "Johann Sebastian Bach.png",
        author: "Elias Gottlob Haussmann",
        license: "PUBLIC_DOMAIN",
        licenseName: "Public domain",
        licenseUrl: null,
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Johann_Sebastian_Bach.png",
        needsReview: false,
      },
    }),
  ],
  works: [
    work("1", "Sinfonía n.º 5 en do sostenido menor", "Simfonia núm. 5 en do sostingut menor", {
      title: "Symphony no. 5 in C sharp minor",
      isFeatured: true,
    }),
    work("1", "La canción de la tierra", "La cançó de la terra", {
      title: "Das Lied von der Erde",
      genre: "VOCAL",
    }),
    work("2", "Sinfonía n.º 5 en do menor, op. 67", "Simfonia núm. 5 en do menor, op. 67", {
      title: "Symphony no. 5 in C minor, op. 67",
      isFeatured: true,
    }),
    work("3", "Suite para violonchelo n.º 1, BWV 1007", "Suite per a violoncel núm. 1, BWV 1007", {
      genre: "CHAMBER",
    }),
    // Más de una página (20) de obras de teclado, para «Ver más».
    ...Array.from({ length: 25 }, (_, i) =>
      work("3", `Preludio y fuga n.º ${i + 1}`, `Preludi i fuga núm. ${i + 1}`, {
        genre: "KEYBOARD",
      }),
    ),
  ],
};
