import { describe, expect, it } from "vitest";
import { recognizeFacets } from "./facet-words.js";

describe("palabras del buscador que son facetas", () => {
  it("«obra para piano y banda del clasicismo»: piano, banda y clasicismo", () => {
    const result = recognizeFacets("obra para piano y banda del clasicismo", []);
    expect(result.facets).toEqual([
      { kind: "scoring", value: "PIANO" },
      { kind: "scoring", value: "WIND_BAND" },
      { kind: "epoch", value: "CLASSICAL" },
    ]);
    // «Obra» no es un título: con alguna faceta, las palabras genéricas no se buscan.
    expect(result.text).toBe("para y del");
  });

  it("sin facetas, las palabras genéricas se buscan como siempre", () => {
    expect(recognizeFacets("obra de Bach", []).text).toBe("obra de Bach");
  });

  it("en catalán, en plural y sin acentos", () => {
    expect(recognizeFacets("quartets de corda romàntics", []).facets).toEqual([
      { kind: "scoring", value: "STRING_QUARTET" },
      { kind: "epoch", value: "ROMANTIC" },
    ]);
    expect(recognizeFacets("simfonies i sonates barroques", []).facets).toEqual([
      { kind: "form", value: "SYMPHONY" },
      { kind: "form", value: "SONATA" },
      { kind: "epoch", value: "BAROQUE" },
    ]);
    expect(recognizeFacets("Sinfonias BARROCAS", []).facets).toEqual([
      { kind: "form", value: "SYMPHONY" },
      { kind: "epoch", value: "BAROQUE" },
    ]);
  });

  it("las expresiones de varias palabras van antes que las sueltas", () => {
    expect(recognizeFacets("cuarteto de cuerda", []).facets).toEqual([
      { kind: "scoring", value: "STRING_QUARTET" },
    ]);
    expect(recognizeFacets("orquesta de cuerda", []).facets).toEqual([
      { kind: "scoring", value: "STRING_ORCHESTRA" },
    ]);
    expect(recognizeFacets("musica de camara", []).facets).toEqual([
      { kind: "genre", value: "CHAMBER" },
    ]);
  });

  it("una faceta quitada cuenta otra vez como texto", () => {
    const result = recognizeFacets("sinfonia fantastica", [{ kind: "form", value: "SYMPHONY" }]);
    expect(result.facets).toEqual([]);
    expect(result.text).toBe("sinfonia fantastica");
  });

  it("no repite una faceta dicha dos veces", () => {
    expect(recognizeFacets("piano y piano", []).facets).toEqual([
      { kind: "scoring", value: "PIANO" },
    ]);
  });

  it("«música clásica» no es el clasicismo: solo cuentan los sustantivos", () => {
    const piano = recognizeFacets("musica clasica para piano", []);
    expect(piano.facets).toEqual([{ kind: "scoring", value: "PIANO" }]);
    expect(piano.text).toBe("para");
    expect(recognizeFacets("música clàssica", []).facets).toEqual([]);
  });

  it("los nombres y los números no son facetas", () => {
    const result = recognizeFacets("la quinta de Mahler", []);
    expect(result.facets).toEqual([]);
    expect(result.text).toBe("la quinta de Mahler");
  });
});
