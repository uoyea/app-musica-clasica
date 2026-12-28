import { describe, expect, it, vi } from "vitest";
import type { ComposerMatch, OpenOpusComposer } from "./catalog.schemas.js";
import {
  composerCandidatesQuery,
  groupCandidates,
  matchComposers,
  mergeMatches,
  proposeMatch,
} from "./composer-matching.js";

const bach: OpenOpusComposer = {
  id: "87",
  complete_name: "Johann Sebastian Bach",
  birth: 1685,
  death: 1750,
  epoch: "Baroque",
};
const adams: OpenOpusComposer = {
  id: "149",
  complete_name: "John Adams",
  birth: 1947,
  death: null,
  epoch: "21st Century",
};
const entity = (id: string) => `http://www.wikidata.org/entity/${id}`;
const row = (name: string, id: string, birth?: string, death?: string) => ({
  name,
  item: entity(id),
  ...(birth && { birth: `${birth}-03-31T00:00:00Z` }),
  ...(death && { death: `${death}-07-28T00:00:00Z` }),
});

describe("lista revisada de compositores", () => {
  describe("propuesta", () => {
    it("con una única candidata con su nombre y sus años, queda enlazado", () => {
      const entry = proposeMatch(bach, [
        { wikidataId: "Q1339", birthYears: [1685], deathYears: [1750] },
        { wikidataId: "Q999", birthYears: [1700], deathYears: [1760] },
      ]);
      expect(entry).toEqual({
        openOpusId: "87",
        name: "Johann Sebastian Bach",
        birthYear: 1685,
        deathYear: 1750,
        status: "MATCHED",
        wikidataId: "Q1339",
        candidates: ["Q1339"],
      });
    });

    it("con dos candidatas con los mismos años, queda pendiente con las dos", () => {
      const entry = proposeMatch(bach, [
        { wikidataId: "Q1", birthYears: [1685], deathYears: [1750] },
        { wikidataId: "Q2", birthYears: [1685], deathYears: [1750] },
      ]);
      expect(entry).toMatchObject({
        status: "PENDING",
        wikidataId: null,
        candidates: ["Q1", "Q2"],
      });
    });

    it("sin candidatas con los mismos años, queda pendiente con las del mismo nombre", () => {
      const entry = proposeMatch(bach, [
        { wikidataId: "Q1339", birthYears: [1684], deathYears: [1750] },
      ]);
      expect(entry).toMatchObject({ status: "PENDING", wikidataId: null, candidates: ["Q1339"] });
    });

    it("sin ninguna con su nombre, queda pendiente con las pistas del buscador", () => {
      const entry = proposeMatch(bach, [], ["Q5", "Q6"]);
      expect(entry).toMatchObject({ status: "PENDING", candidates: ["Q5", "Q6"] });
    });

    it("un compositor vivo no se enlaza con quien tiene fecha de muerte", () => {
      const entry = proposeMatch(adams, [
        { wikidataId: "Q1", birthYears: [1947], deathYears: [2020] },
      ]);
      expect(entry.status).toBe("PENDING");
      const alive = proposeMatch(adams, [{ wikidataId: "Q2", birthYears: [1947], deathYears: [] }]);
      expect(alive).toMatchObject({ status: "MATCHED", wikidataId: "Q2" });
    });

    it("vale cualquiera de los años que da Wikidata", () => {
      const entry = proposeMatch(bach, [
        { wikidataId: "Q1339", birthYears: [1684, 1685], deathYears: [1750] },
      ]);
      expect(entry.status).toBe("MATCHED");
    });

    it("sin año de nacimiento en Open Opus, no se enlaza solo", () => {
      const entry = proposeMatch({ ...bach, birth: null }, [
        { wikidataId: "Q1339", birthYears: [1685], deathYears: [1750] },
      ]);
      expect(entry.status).toBe("PENDING");
    });
  });

  describe("consulta a Wikidata", () => {
    it("escapa los nombres dentro de la consulta", () => {
      const query = composerCandidatesQuery(['Ana "la" Pérez', "Back\\slash"]);
      expect(query).toContain('"Ana \\"la\\" Pérez"@en');
      expect(query).toContain('"Back\\\\slash"@en');
    });

    it("junta los años de cada elemento y descarta lo que no es un elemento", () => {
      const grouped = groupCandidates([
        row("Johann Sebastian Bach", "Q1339", "1685", "1750"),
        { ...row("Johann Sebastian Bach", "Q1339", "1684", "1750") },
        row("Johann Sebastian Bach", "Q2"),
        { name: "Johann Sebastian Bach", item: "https://otro.example/Q3" },
      ]);
      expect(grouped.get("Johann Sebastian Bach")).toEqual([
        { wikidataId: "Q1339", birthYears: [1685, 1684], deathYears: [1750] },
        { wikidataId: "Q2", birthYears: [], deathYears: [] },
      ]);
    });
  });

  describe("al volver a proponer", () => {
    const corrected: ComposerMatch = {
      openOpusId: "87",
      name: "Johann Sebastian Bach",
      birthYear: 1685,
      deathYear: 1750,
      status: "REVIEWED",
      wikidataId: "Q1339",
      candidates: [],
    };

    it("conserva lo que ya estaba, también las correcciones, y ordena por id", () => {
      const proposal = proposeMatch(bach, []);
      const newcomer = proposeMatch(adams, [], []);
      expect(mergeMatches([corrected], [proposal, newcomer])).toEqual([corrected, newcomer]);
    });

    it("solo consulta Wikidata por los compositores nuevos y avisa de los que ya no están", async () => {
      const gone: ComposerMatch = { ...corrected, openOpusId: "5", name: "Ya no está" };
      const sparql = vi.fn(async () => [row("John Adams", "Q2", "1947")]);
      const search = vi.fn(async () => []);
      const report = await matchComposers({
        openOpus: {
          composers: async () => ({ valid: [bach, adams], rejected: [] }),
        },
        wikimedia: { sparql, search },
        existing: [corrected, gone],
      });

      expect(sparql).toHaveBeenCalledTimes(1);
      expect(sparql.mock.calls[0]).toEqual([expect.stringContaining('"John Adams"@en')]);
      expect(sparql.mock.calls[0]).not.toEqual([expect.stringContaining("Bach")]);
      expect(search).not.toHaveBeenCalled();
      expect(report.added).toEqual([
        expect.objectContaining({ openOpusId: "149", status: "MATCHED" }),
      ]);
      expect(report.list.map((entry) => entry.openOpusId)).toEqual(["5", "87", "149"]);
      expect(report.missing).toEqual([gone]);
      expect(report.pending).toEqual([]);
    });

    it("si nadie tiene su nombre, pide pistas al buscador para revisarlo", async () => {
      const report = await matchComposers({
        openOpus: { composers: async () => ({ valid: [bach], rejected: [] }) },
        wikimedia: {
          sparql: async () => [],
          search: async () => [
            { id: "Q1339", label: "Johann Sebastian Bach", description: "compositor" },
          ],
        },
        existing: [],
      });
      expect(report.pending).toEqual([
        {
          entry: expect.objectContaining({ status: "PENDING", candidates: ["Q1339"] }),
          hints: [{ id: "Q1339", text: "Johann Sebastian Bach: compositor" }],
        },
      ]);
    });

    it("si el buscador no responde, queda pendiente sin pistas y lo dice", async () => {
      const report = await matchComposers({
        openOpus: { composers: async () => ({ valid: [bach], rejected: [] }) },
        wikimedia: {
          sparql: async () => [],
          search: async () => {
            throw new Error("El buscador de Wikidata no respondió: ocupado");
          },
        },
        existing: [],
      });
      expect(report.list).toEqual([expect.objectContaining({ status: "PENDING", candidates: [] })]);
      expect(report.pending[0]!.hints).toEqual([
        { id: null, text: "El buscador de Wikidata no respondió: ocupado" },
      ]);
    });
  });
});
