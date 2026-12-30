import { describe, expect, it, vi } from "vitest";
import {
  WORK_TYPES,
  fetchWorks,
  parseComposerInfo,
  parseWorks,
  workInstrumentationQuery,
  workLabelsQuery,
} from "./wikidata-catalog.js";

const e = (id: string) => `http://www.wikidata.org/entity/${id}`;

describe("datos de Wikidata para la copia", () => {
  it("de cada compositor junta nombres, años y retrato", () => {
    const info = parseComposerInfo([
      {
        item: e("Q1339"),
        en: "Johann Sebastian Bach",
        es: "Johann Sebastian Bach",
        birth: "1685-03-31T00:00:00Z",
        death: "1750-07-28T00:00:00Z",
        image: "http://commons.wikimedia.org/wiki/Special:FilePath/Johann%20Sebastian%20Bach.png",
      },
      { item: e("Q1339"), ca: "Johann Sebastian Bach", birth: "1685-03-21T00:00:00Z" },
    ]);
    expect(info.get("Q1339")).toEqual({
      wikidataId: "Q1339",
      labelEn: "Johann Sebastian Bach",
      labelEs: "Johann Sebastian Bach",
      labelCa: "Johann Sebastian Bach",
      birthYears: [1685],
      deathYears: [1750],
      image: "Johann Sebastian Bach.png",
    });
  });

  it("solo pide obras de los tipos admitidos", () => {
    const query = workLabelsQuery(["Q1339"]);
    for (const type of WORK_TYPES) expect(query).toContain(`wd:${type}`);
    expect(query).toContain("VALUES ?composer { wd:Q1339 }");
  });

  it("pide la instrumentación (P870) de las obras de los compositores", () => {
    const query = workInstrumentationQuery(["Q1339"]);
    expect(query).toContain("VALUES ?composer { wd:Q1339 }");
    expect(query).toContain("wdt:P870 ?instrument");
  });

  it("junta nombres, catálogos conocidos y opus de cada obra, por compositor", () => {
    const works = parseWorks(
      [
        {
          item: e("Q161778"),
          composer: e("Q1339"),
          en: "Brandenburg Concerto No.1",
          es: "Concierto de Brandeburgo n.º 1",
        },
        { item: e("Q161778"), composer: e("Q1339"), ca: "Concert de Brandenburg núm. 1" },
        { item: e("Q5"), composer: e("Q1339") },
        { item: e("Q5"), composer: e("Q254") },
      ],
      [
        { item: e("Q161778"), code: "1046", catalog: e("Q214203") },
        { item: e("Q161778"), code: "999", catalog: e("Q999999") },
      ],
      [{ item: e("Q5"), opus: "27, No. 2" }],
      [
        { item: e("Q161778"), instrument: e("Q8355") },
        { item: e("Q161778"), instrument: e("Q8355") },
        { item: e("Q161778"), instrument: e("Q1090674") },
        { item: e("Q5"), instrument: e("Q5994") },
      ],
    );
    const bach = works.get("Q1339")!;
    expect(bach.map((work) => work.wikidataId)).toEqual(["Q161778", "Q5"]);
    expect(bach[0]).toMatchObject({
      labelEn: "Brandenburg Concerto No.1",
      labelEs: "Concierto de Brandeburgo n.º 1",
      labelCa: "Concert de Brandenburg núm. 1",
    });
    // El catálogo desconocido (Q999999) no se guarda.
    expect(bach[0]!.codes).toEqual(new Map([["Q214203", new Set(["1046"])]]));
    // Una obra con dos compositores está en los dos, con sus códigos.
    expect(bach[1]!.codes).toEqual(new Map([["OPUS", new Set(["27/2"])]]));
    expect(works.get("Q254")![0]!.codes).toEqual(new Map([["OPUS", new Set(["27/2"])]]));
    // La instrumentación (P870), tal cual viene y sin repetir, también en los dos compositores.
    expect(bach[0]!.instrumentation).toEqual(["Q8355", "Q1090674"]);
    expect(works.get("Q254")![0]!.instrumentation).toEqual(["Q5994"]);
  });

  it("pide las obras por grupos y avisa del avance", async () => {
    const sparql = vi.fn(async () => []);
    const progress = vi.fn();
    const ids = Array.from({ length: 10 }, (_, i) => `Q${i + 1}`);
    await fetchWorks({ sparql }, ids, progress);
    // 2 grupos (8 + 2) × 4 consultas: nombres, catálogos, opus e instrumentación.
    expect(sparql).toHaveBeenCalledTimes(8);
    expect(progress.mock.calls).toEqual([
      [8, 10],
      [10, 10],
    ]);
  });
});
