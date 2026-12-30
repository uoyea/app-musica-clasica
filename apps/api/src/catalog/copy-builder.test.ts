import { describe, expect, it } from "vitest";
import type {
  ComposerMatch,
  CopyPortrait,
  OpenOpusComposer,
  OpenOpusWork,
} from "./catalog.schemas.js";
import {
  type CopyInputs,
  buildCopy,
  chooseTitle,
  withoutComposerSuffix,
  tooManyDiscarded,
} from "./copy-builder.js";
import type { ComposerInfo, WorkInfo } from "./wikidata-catalog.js";
import type { CatalogKey } from "./work-linking.js";

const BWV = "Q214203";

const bach: OpenOpusComposer = {
  id: "87",
  complete_name: "Johann Sebastian Bach",
  birth: 1685,
  death: 1750,
  epoch: "Baroque",
};
const unknown: OpenOpusComposer = {
  id: "999",
  complete_name: "Sin Enlace",
  birth: 1900,
  death: 1980,
  epoch: "20th Century",
};

const ooWork = (id: string, title: string, changes: Partial<OpenOpusWork> = {}): OpenOpusWork => ({
  id,
  title,
  subtitle: "",
  genre: "Orchestral",
  popular: false,
  recommended: false,
  ...changes,
});

const match = (openOpusId: string, wikidataId: string | null): ComposerMatch => ({
  openOpusId,
  name: "x",
  birthYear: null,
  deathYear: null,
  status: wikidataId === null ? "REVIEWED" : "MATCHED",
  wikidataId,
  candidates: [],
});

const info = (wikidataId: string, changes: Partial<ComposerInfo> = {}): ComposerInfo => ({
  wikidataId,
  labelEn: null,
  labelEs: null,
  labelCa: null,
  birthYears: [],
  deathYears: [],
  image: null,
  ...changes,
});

const wdWork = (
  wikidataId: string,
  composerId: string,
  changes: Partial<WorkInfo> = {},
  codes: Array<[CatalogKey, string]> = [],
): WorkInfo => ({
  wikidataId,
  composerId,
  labelEn: null,
  labelEs: null,
  labelCa: null,
  codes: new Map(codes.map(([catalog, code]) => [catalog, new Set([code])])),
  instrumentation: [],
  ...changes,
});

const portrait: CopyPortrait = {
  file: "Q1339.png",
  commonsFile: "Johann Sebastian Bach.png",
  author: "Elias Gottlob Haussmann",
  license: "PUBLIC_DOMAIN",
  licenseName: "Public domain",
  licenseUrl: null,
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Johann_Sebastian_Bach.png",
  needsReview: false,
};

function inputs(changes: Partial<CopyInputs> = {}): CopyInputs {
  return {
    openOpusComposers: [bach],
    openOpusWorks: new Map(),
    matches: [match("87", "Q1339")],
    extras: [],
    composerInfo: new Map([
      [
        "Q1339",
        info("Q1339", { labelEs: "Johann Sebastian Bach", labelCa: "Johann Sebastian Bach" }),
      ],
    ]),
    wikidataWorks: new Map(),
    portraits: new Map([["Q1339", portrait]]),
    downloadedAt: new Date("2026-12-28T10:00:00Z"),
    ...changes,
  };
}

describe("armado de la copia", () => {
  it("un compositor enlazado lleva sus nombres de Wikidata, su época y su retrato", () => {
    const { copy } = buildCopy(
      inputs({
        composerInfo: new Map([
          ["Q1339", info("Q1339", { labelEs: "J. S. Bach (es)", labelCa: "J. S. Bach (ca)" })],
        ]),
      }),
    );
    expect(copy.composers).toEqual([
      {
        openOpusId: "87",
        wikidataId: "Q1339",
        name: "Johann Sebastian Bach",
        nameEs: "J. S. Bach (es)",
        nameCa: "J. S. Bach (ca)",
        birthYear: 1685,
        deathYear: 1750,
        epoch: "BAROQUE",
        portrait,
      },
    ]);
    expect(copy).toMatchObject({ version: 1, downloadedAt: "2026-12-28T10:00:00.000Z" });
  });

  it("un compositor sin elemento de Wikidata entra sin retrato, con su nombre original y sus obras sin enlazar", () => {
    const { copy } = buildCopy(
      inputs({
        openOpusComposers: [unknown],
        matches: [match("999", null)],
        openOpusWorks: new Map([["999", [ooWork("1", "Turandot")]]]),
      }),
    );
    expect(copy.composers[0]).toMatchObject({
      wikidataId: null,
      name: "Sin Enlace",
      nameEs: "Sin Enlace",
      nameCa: "Sin Enlace",
      portrait: null,
    });
    expect(copy.works[0]).toMatchObject({
      wikidataId: null,
      titleEs: "Turandot",
      titleEsSource: "ORIGINAL",
    });
  });

  describe("títulos", () => {
    const linked = (title: string, labels: Partial<WorkInfo>) =>
      buildCopy(
        inputs({
          openOpusWorks: new Map([["87", [ooWork("9411", title)]]]),
          wikidataWorks: new Map([
            ["Q1339", [wdWork("Q161778", "Q1339", labels, [[BWV, "1046"]])]],
          ]),
        }),
      ).copy.works[0];

    it("obra enlazada con un título formulario: las reglas van antes que Wikidata", () => {
      expect(
        linked('Symphony no. 6 in F major, BWV.1046, "Pastoral"', {
          labelEs: "Sinfonía n.º 6",
          labelCa: "Simfonia núm. 6",
        }),
      ).toMatchObject({
        wikidataId: "Q161778",
        titleEs: 'Sinfonía n.º 6 en fa mayor, BWV.1046, "Pastoral"',
        titleEsSource: "RULES",
        titleCa: 'Simfonia núm. 6 en fa major, BWV.1046, "Pastoral"',
        titleCaSource: "RULES",
      });
    });

    it("una obra enlazada lleva su instrumentación de Wikidata; sin enlazar, ninguna", () => {
      expect(
        linked("Brandenburg Concerto no. 1, BWV.1046", { instrumentation: ["Q8355"] }),
      ).toMatchObject({
        instrumentation: ["Q8355"],
      });
      const { copy } = buildCopy(
        inputs({ openOpusWorks: new Map([["87", [ooWork("9411", "Sonata")]]]) }),
      );
      expect(copy.works[0]).toMatchObject({ wikidataId: null, instrumentation: [] });
    });

    it("obra enlazada que las reglas no entienden, con nombre en castellano y no en catalán: Wikidata y el original", () => {
      expect(
        linked("Brandenburg Concerto no. 1, BWV.1046", {
          labelEs: "Concierto de Brandeburgo n.º 1",
        }),
      ).toMatchObject({
        titleEs: "Concierto de Brandeburgo n.º 1",
        titleEsSource: "WIKIDATA",
        titleCa: "Brandenburg Concerto no. 1, BWV.1046",
        titleCaSource: "ORIGINAL",
      });
    });

    it("sin enlazar: las reglas, y si no entienden el título entero, el original", () => {
      const { copy } = buildCopy(
        inputs({
          openOpusWorks: new Map([
            [
              "87",
              [
                ooWork("1", "Symphony no. 5 in C sharp minor"),
                ooWork("2", "Turandot"),
                ooWork("3", "Sonata for Violin and Celesta in D major"),
              ],
            ],
          ]),
        }),
      );
      expect(copy.works.map((work) => [work.titleEs, work.titleEsSource, work.titleCa])).toEqual([
        ["Sinfonía n.º 5 en do sostenido menor", "RULES", "Simfonia núm. 5 en do sostingut menor"],
        ["Turandot", "ORIGINAL", "Turandot"],
        [
          "Sonata for Violin and Celesta in D major",
          "ORIGINAL",
          "Sonata for Violin and Celesta in D major",
        ],
      ]);
    });

    describe("paréntesis con el compositor", () => {
      const rachmaninoff = ["Sergei Rachmaninoff", "Serguéi Rajmáninov", "Serguei Rakhmàninov"];
      it.each([
        ["Simfonia núm. 6 (Beethoven)", ["Ludwig van Beethoven"], "Simfonia núm. 6"],
        ["Concierto para piano n.º 3 (Rajmáninov)", rachmaninoff, "Concierto para piano n.º 3"],
        ["Concert per a piano núm. 1 (Rakhmàninov)", rachmaninoff, "Concert per a piano núm. 1"],
        ["Suite de Danzas (Bártok)", ["Béla Bartók"], "Suite de Danzas"],
        ["Athalia (Händel)", ["George Frideric Handel"], "Athalia"],
        ["Missa de Beata Virgine (Josquin)", ["Josquin Des Prez"], "Missa de Beata Virgine"],
        ["The Juniper Tree (ópera)", ["Philip Glass"], "The Juniper Tree (ópera)"],
        ["Concertino (Op. 107)", ["Cécile Chaminade"], "Concertino (Op. 107)"],
        ["Preludi i fuga (BWV 849)", ["Johann Sebastian Bach"], "Preludi i fuga (BWV 849)"],
        ["Carceleras (Romanza)", ["Ruperto Chapí"], "Carceleras (Romanza)"],
        ["Sinfonía (Beethoven) n.º 2", ["Ludwig van Beethoven"], "Sinfonía (Beethoven) n.º 2"],
        ["(Beethoven)", ["Ludwig van Beethoven"], "(Beethoven)"],
      ])("«%s» queda «%s»", (label, names, expected) => {
        expect(withoutComposerSuffix(label, names)).toBe(expected);
      });

      it("se quita al armar la copia, con los nombres del compositor en los tres idiomas", () => {
        const { copy } = buildCopy(
          inputs({
            composerInfo: new Map([
              [
                "Q1339",
                info("Q1339", { labelEs: "Juan Sebastián Bach", labelCa: "Joan Sebastià Bach" }),
              ],
            ]),
            openOpusWorks: new Map([["87", [ooWork("9411", "Brandenburg Concerto, BWV.1046")]]]),
            wikidataWorks: new Map([
              [
                "Q1339",
                [
                  wdWork(
                    "Q161778",
                    "Q1339",
                    { labelEs: "Concierto (Sebastián)", labelCa: "Concert (Bach)" },
                    [[BWV, "1046"]],
                  ),
                ],
              ],
            ]),
          }),
        );
        expect(copy.works[0]).toMatchObject({ titleEs: "Concierto", titleCa: "Concert" });
      });
    });

    it("un nombre de Wikidata demasiado largo se salta", () => {
      expect(chooseTitle("Original", undefined, "x".repeat(301))).toEqual({
        title: "Original",
        source: "ORIGINAL",
      });
    });
  });

  it("guarda subtítulo, género y destacadas como dice Open Opus", () => {
    const { copy } = buildCopy(
      inputs({
        openOpusWorks: new Map([
          [
            "87",
            [
              ooWork("1", "Obra", {
                subtitle: "For chamber orchestra",
                genre: "Chamber",
                popular: true,
              }),
              ooWork("2", "Otra", { recommended: true }),
              ooWork("3", "Otra más"),
            ],
          ],
        ]),
      }),
    );
    expect(copy.works.map((work) => [work.subtitle, work.genre, work.isFeatured])).toEqual([
      ["For chamber orchestra", "CHAMBER", true],
      [null, "ORCHESTRAL", true],
      [null, "ORCHESTRAL", false],
    ]);
  });

  it("dos obras de compositores distintos que apuntan a la misma de Wikidata quedan sin enlazar", () => {
    const mozart: OpenOpusComposer = { ...bach, id: "196", complete_name: "W. A. Mozart" };
    const shared = (composer: string) =>
      wdWork("Q50", composer, { labelEs: "Compartida" }, [[BWV, "50"]]);
    const { copy } = buildCopy(
      inputs({
        openOpusComposers: [bach, mozart],
        matches: [match("87", "Q1339"), match("196", "Q254")],
        composerInfo: new Map([
          ["Q1339", info("Q1339")],
          ["Q254", info("Q254")],
        ]),
        openOpusWorks: new Map([
          ["87", [ooWork("1", "Cantata, BWV.50")]],
          ["196", [ooWork("2", "Cantata, BWV.50")]],
        ]),
        wikidataWorks: new Map([
          ["Q1339", [shared("Q1339")]],
          ["Q254", [shared("Q254")]],
        ]),
      }),
    );
    expect(copy.works.map((work) => [work.wikidataId, work.titleEsSource])).toEqual([
      [null, "RULES"],
      [null, "RULES"],
    ]);
  });

  describe("lista propia", () => {
    const clara = { wikidataId: "Q7294", name: "Clara Schumann" };

    it("el compositor y sus obras salen de Wikidata, sin época ni género", () => {
      const { copy } = buildCopy(
        inputs({
          openOpusComposers: [],
          matches: [],
          extras: [clara],
          composerInfo: new Map([
            [
              "Q7294",
              info("Q7294", {
                labelEn: "Clara Schumann",
                labelEs: "Clara Schumann",
                birthYears: [1819],
                deathYears: [1896],
              }),
            ],
          ]),
          wikidataWorks: new Map([
            [
              "Q7294",
              [
                wdWork("Q1", "Q7294", {
                  labelEn: "Piano Trio in G minor",
                  labelCa: "Trio en sol menor",
                  instrumentation: ["Q5994", "Q8355", "Q8371"],
                }),
                wdWork("Q2", "Q7294"),
              ],
            ],
          ]),
          portraits: new Map(),
        }),
      );
      expect(copy.composers[0]).toMatchObject({
        openOpusId: null,
        wikidataId: "Q7294",
        name: "Clara Schumann",
        birthYear: 1819,
        deathYear: 1896,
        epoch: null,
        portrait: null,
      });
      expect(copy.works).toEqual([
        {
          openOpusId: null,
          wikidataId: "Q1",
          composer: { wikidataId: "Q7294" },
          title: "Piano Trio in G minor",
          subtitle: null,
          titleEs: "Trío con piano en sol menor",
          titleEsSource: "RULES",
          titleCa: "Trio amb piano en sol menor",
          titleCaSource: "RULES",
          genre: null,
          isFeatured: false,
          instrumentation: ["Q5994", "Q8355", "Q8371"],
        },
      ]);
    });

    it("una obra sin nombre se descarta con su motivo; una ya enlazada no se repite", () => {
      const { copy, discarded, discardedWorks, stats } = buildCopy(
        inputs({
          extras: [clara],
          composerInfo: new Map([
            ["Q1339", info("Q1339")],
            ["Q7294", info("Q7294")],
          ]),
          openOpusWorks: new Map([["87", [ooWork("9411", "Concerto, BWV.1046")]]]),
          wikidataWorks: new Map([
            ["Q1339", [wdWork("Q161778", "Q1339", {}, [[BWV, "1046"]])]],
            ["Q7294", [wdWork("Q161778", "Q7294", { labelEn: "Repetida" }), wdWork("Q3", "Q7294")]],
          ]),
        }),
      );
      expect(copy.works.map((work) => work.wikidataId)).toEqual(["Q161778"]);
      expect(stats.alreadyLinked).toBe(1);
      expect(discardedWorks).toBe(1);
      expect(discarded).toEqual([
        {
          item: "Obra Q3 de Clara Schumann",
          reason: "No tiene nombre en inglés, castellano ni catalán",
        },
      ]);
    });
  });

  it("una obra no válida se descarta con su motivo y las demás entran", () => {
    const { copy, discarded, discardedWorks } = buildCopy(
      inputs({
        openOpusWorks: new Map([["87", [ooWork("1", "Válida"), ooWork("2", "x".repeat(301))]]]),
      }),
    );
    expect(copy.works).toHaveLength(1);
    expect(discardedWorks).toBe(1);
    expect(discarded[0]).toMatchObject({ item: expect.stringContaining("Open Opus 2") });
  });

  it.each([
    [1000, 1, false],
    [98, 2, true],
    [99, 1, false],
    [0, 0, false],
  ])("con %s válidas y %s descartadas, ¿demasiadas? %s", (kept, discarded, expected) => {
    expect(tooManyDiscarded(kept, discarded)).toBe(expected);
  });
});
