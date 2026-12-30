import type { Labels } from "@music/schemas";
import { describe, expect, it } from "vitest";
import {
  type RawClaim,
  type WikidataFactsApi,
  fetchWorkFacts,
  parseWorkFacts,
} from "./wikidata-facts.js";

const snak = (datavalue: unknown) => ({ snaktype: "value", datavalue });
const timeValue = (time: string, precision = 9) => ({ value: { time, precision } });
const itemValue = (id: string) => ({ value: { id } });
const claim = (datavalue: unknown, changes: Partial<RawClaim> = {}): RawClaim => ({
  mainsnak: snak(datavalue),
  rank: "normal",
  ...changes,
});

const LABELS = new Map<string, Labels>([
  ["Q374336", { es: "Theater an der Wien", en: "Theater an der Wien" }],
  ["Q309994", { es: "do menor", ca: "do menor", en: "C minor" }],
  ["Q5994", { es: "piano", ca: "piano", en: "piano" }],
  ["Q100", { en: "Allegro" }],
  ["Q101", { en: "Andante" }],
]);

describe("datos básicos de Wikidata (F-03)", () => {
  it("lee año con intervalo, estreno, lugar, tonalidad, instrumentos, duración y movimientos", () => {
    const facts = parseWorkFacts(
      {
        P571: [
          claim(timeValue("+1807-00-00T00:00:00Z"), {
            qualifiers: {
              P1319: [snak(timeValue("+1804-00-00T00:00:00Z"))],
              P1326: [snak(timeValue("+1808-00-00T00:00:00Z"))],
            },
          }),
        ],
        P1191: [claim(timeValue("+1808-12-22T00:00:00Z", 11))],
        P4647: [claim(itemValue("Q374336"))],
        P826: [claim(itemValue("Q309994"))],
        P870: [claim(itemValue("Q5994")), claim(itemValue("Q5994"))],
        P2047: [
          claim({ value: { amount: "+1980", unit: "http://www.wikidata.org/entity/Q11574" } }),
        ],
        P527: [
          claim(itemValue("Q101"), { qualifiers: { P1545: [snak({ value: "2" })] } }),
          claim(itemValue("Q100"), { qualifiers: { P1545: [snak({ value: "1" })] } }),
        ],
      },
      LABELS,
    );
    expect(facts.facts).toEqual([
      { kind: "YEAR", from: 1804, to: 1808 },
      { kind: "PREMIERE_DATE", date: "1808-12-22" },
      { kind: "PREMIERE_PLACE", item: { qid: "Q374336", labels: LABELS.get("Q374336") } },
      { kind: "KEY", item: { qid: "Q309994", labels: LABELS.get("Q309994") } },
      { kind: "INSTRUMENTS", items: [{ qid: "Q5994", labels: LABELS.get("Q5994") }] },
      { kind: "DURATION", minutes: 33 },
    ]);
    expect(facts.movements).toEqual([
      { position: 1, title: { en: "Allegro" } },
      { position: 2, title: { en: "Andante" } },
    ]);
  });

  it("guarda solo la precisión de la fecha y prefiere las afirmaciones preferidas", () => {
    const { facts } = parseWorkFacts(
      {
        P571: [claim(timeValue("+1820-00-00T00:00:00Z"))],
        P1191: [
          claim(timeValue("+1900-01-01T00:00:00Z", 11)),
          claim(timeValue("+1824-05-00T00:00:00Z", 10), { rank: "preferred" }),
        ],
      },
      new Map(),
    );
    expect(facts).toEqual([
      { kind: "YEAR", from: 1820, to: null },
      { kind: "PREMIERE_DATE", date: "1824-05" },
    ]);
  });

  it("ignora lo obsoleto, lo desconocido y las unidades que no son de tiempo", () => {
    const { facts, movements } = parseWorkFacts(
      {
        P571: [claim(timeValue("+1800-00-00T00:00:00Z"), { rank: "deprecated" })],
        P1191: [{ mainsnak: { snaktype: "somevalue" }, rank: "normal" }],
        P2047: [claim({ value: { amount: "+3", unit: "http://www.wikidata.org/entity/Q11573" } })],
        P527: [claim(itemValue("Q999"))],
      },
      new Map(),
    );
    expect(facts).toEqual([]);
    // Un movimiento sin nombre en ningún idioma no se puede mostrar.
    expect(movements).toEqual([]);
  });

  it("solo pide los nombres de lo que hace falta, y nada si la obra no existe", async () => {
    const asked: string[][] = [];
    const api: WikidataFactsApi = {
      getClaims: async (id) => (id === "Q1" ? { P826: [claim(itemValue("Q309994"))] } : null),
      getLabels: async (ids) => {
        asked.push([...ids]);
        return LABELS;
      },
    };
    expect(await fetchWorkFacts(api, "Q2")).toEqual({ facts: [], movements: [] });
    expect((await fetchWorkFacts(api, "Q1")).facts).toHaveLength(1);
    expect(asked).toEqual([["Q309994"]]);
  });
});
