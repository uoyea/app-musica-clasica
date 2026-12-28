import { describe, expect, it } from "vitest";
import {
  type CatalogKey,
  type WikidataWork,
  catalogCodesInTitle,
  linkWorks,
  normalizeNumber,
  wikidataCodeNumber,
} from "./work-linking.js";

const BWV = "Q214203";
const KOECHEL = "Q162478";
const KIRKPATRICK = "Q65965844";
const HOBOKEN = "Q739093";

function wd(
  id: string,
  codes: Array<[CatalogKey, string]>,
  labelEn: string | null = null,
): WikidataWork {
  const map = new Map<CatalogKey, Set<string>>();
  for (const [catalog, code] of codes) {
    const set = map.get(catalog) ?? new Set<string>();
    set.add(wikidataCodeNumber(code));
    map.set(catalog, set);
  }
  return { wikidataId: id, labelEn, codes: map };
}

const plain = (codes: Map<CatalogKey, Set<string>>) =>
  Object.fromEntries([...codes].map(([catalog, numbers]) => [catalog, [...numbers]]));

describe("enlace de obras con Wikidata", () => {
  describe("números de catálogo en los títulos de Open Opus", () => {
    it.each([
      ["Brandenburg Concerto no. 1 in F major, BWV.1046", { [BWV]: ["1046"] }],
      ["Piano Sonata no. 14 in C sharp minor, op. 27 no. 2", { OPUS: ["27/2"] }],
      ["Trio Sonata in B flat major, op. 1, no. 5", { OPUS: ["1/5"] }],
      ["Keyboard Sonata in E flat major, Hob.XVI:52", { [HOBOKEN]: ["XVI:52"] }],
      [
        "Rondo in A minor, K.511",
        { [KOECHEL]: ["511"], Q22338962: ["511"], Q22340538: ["511"], [KIRKPATRICK]: ["511"] },
      ],
      ["Symphony no. 5 in C sharp minor", {}],
      ["Variations on a theme, Book 1", {}],
    ])("«%s»", (title, expected) => {
      expect(plain(catalogCodesInTitle(title))).toEqual(expected);
    });
  });

  describe("números de catálogo de Wikidata", () => {
    it.each([
      ["1046", "1046"],
      ["RV 718", "718"],
      ["K 27", "27"],
      ["496a", "496A"],
      ["27, No. 2", "27/2"],
      ["12/2", "12/2"],
      ["XXVIII:7", "XXVIII:7"],
      ["Hob. XVI:52", "XVI:52"],
      ["1:1350", "1:1350"],
      ["XC 3‑5", "3-5"],
    ])("«%s» → «%s»", (code, number) => {
      expect(wikidataCodeNumber(code)).toBe(number);
    });

    it("normaliza separadores, mayúsculas y el punto final", () => {
      expect(normalizeNumber("27 no. 2")).toBe("27/2");
      expect(normalizeNumber("841–843.")).toBe("841-843");
    });
  });

  it("enlaza la obra con el mismo compositor y número de catálogo, si es la única candidata", () => {
    const linked = linkWorks(
      [{ openOpusId: "9411", title: "Brandenburg Concerto no. 1 in F major, BWV.1046" }],
      [
        wd("Q161778", [[BWV, "1046"]]),
        wd("Q139100957", [[BWV, "1046a"]]),
        wd("Q208224", [[BWV, "1046-1051"]]),
      ],
    );
    expect(linked).toEqual(new Map([["9411", "Q161778"]]));
  });

  it("enlaza por el título completo, sin distinguir mayúsculas ni comillas", () => {
    const linked = linkWorks(
      [{ openOpusId: "1", title: "Harmonielehre" }],
      [wd("Q5", [], "harmonielehre")],
    );
    expect(linked.get("1")).toBe("Q5");
  });

  it("con dos candidatas, no se enlaza", () => {
    const linked = linkWorks(
      [{ openOpusId: "1", title: "Piano Sonata no. 5 in C minor, op. 10" }],
      [wd("Q1", [["OPUS", "10"]]), wd("Q2", [["OPUS", "10"]])],
    );
    expect(linked.size).toBe(0);
  });

  it("si dos obras de Open Opus apuntan a la misma de Wikidata, no se enlaza ninguna", () => {
    const linked = linkWorks(
      [
        { openOpusId: "1", title: "Sonata in D minor, K.9" },
        { openOpusId: "2", title: "Pastorale in D minor, K.9, L.413" },
        { openOpusId: "3", title: "Sonata in E major, K.380" },
      ],
      [wd("Q9", [[KIRKPATRICK, "9"]]), wd("Q380", [[KIRKPATRICK, "380"]])],
    );
    expect(linked).toEqual(new Map([["3", "Q380"]]));
  });

  it("el mismo número en otro catálogo no cuenta", () => {
    const linked = linkWorks(
      [{ openOpusId: "1", title: "Concerto in C major, op. 4" }],
      [wd("Q1", [[BWV, "4"]])],
    );
    expect(linked.size).toBe(0);
  });

  it("el mismo opus en dos compositores no se mezcla: solo se comparan obras del mismo", () => {
    const beethoven = [wd("Q100", [["OPUS", "55"]])];
    const otro = [wd("Q200", [["OPUS", "55"]])];
    const work = { openOpusId: "1", title: "Symphony no. 3 in E flat major, op. 55" };
    expect(linkWorks([work], beethoven).get("1")).toBe("Q100");
    expect(linkWorks([work], otro).get("1")).toBe("Q200");
  });

  it("un prefijo que no está en la tabla no sirve para enlazar", () => {
    const linked = linkWorks(
      [{ openOpusId: "1", title: "Sonata, XYZ.12" }],
      [wd("Q1", [[BWV, "12"]])],
    );
    expect(linked.size).toBe(0);
  });
});
