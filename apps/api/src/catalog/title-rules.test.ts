import { describe, expect, it } from "vitest";
import { translateTitle } from "./title-rules.js";

describe("reglas de títulos", () => {
  it("traduce el ejemplo de la spec", () => {
    expect(translateTitle("Symphony no. 5 in C sharp minor")).toEqual({
      es: "Sinfonía n.º 5 en do sostenido menor",
      ca: "Simfonia núm. 5 en do sostingut menor",
    });
  });

  it.each([
    [
      "Violin Concerto in D major, op. 61",
      "Concierto para violín en re mayor, op. 61",
      "Concert per a violí en re major, op. 61",
    ],
    [
      "String Quartet no. 14 in D minor, D.810",
      "Cuarteto de cuerda n.º 14 en re menor, D.810",
      "Quartet de corda núm. 14 en re menor, D.810",
    ],
    [
      "Piano Sonata no. 14 in C sharp minor, op. 27 no. 2",
      "Sonata para piano n.º 14 en do sostenido menor, op. 27 n.º 2",
      "Sonata per a piano núm. 14 en do sostingut menor, op. 27 núm. 2",
    ],
    [
      "Trio Sonata in B flat major, op. 1, no. 5",
      "Sonata en trío en si bemol mayor, op. 1, n.º 5",
      "Sonata en trio en si bemoll major, op. 1, núm. 5",
    ],
    ["Mass in B minor, BWV.232", "Misa en si menor, BWV.232", "Missa en si menor, BWV.232"],
    ["Fugue in G, BWV.577", "Fuga en sol, BWV.577", "Fuga en sol, BWV.577"],
    ["3 Songs, op. 7", "3 canciones, op. 7", "3 cançons, op. 7"],
    ["Symphony no. 9", "Sinfonía n.º 9", "Simfonia núm. 9"],
    ["Sonata in A major, K.331", "Sonata en la mayor, K.331", "Sonata en la major, K.331"],
    ["Adagio in G minor", "Adagio en sol menor", "Adagio en sol menor"],
    [
      "Keyboard Sonata in E flat major, Hob.XVI:52",
      "Sonata para teclado en mi bemol mayor, Hob.XVI:52",
      "Sonata per a teclat en mi bemoll major, Hob.XVI:52",
    ],
    [
      "Overture in E-flat major, T.114 bis",
      "Obertura en mi bemol mayor, T.114 bis",
      "Obertura en mi bemoll major, T.114 bis",
    ],
  ])("«%s»", (title, es, ca) => {
    expect(translateTitle(title)).toEqual({ es, ca });
  });

  it("conserva el apodo entre comillas como viene", () => {
    expect(translateTitle('Symphony no. 3 in E flat major, op. 55, "Eroica"')).toEqual({
      es: 'Sinfonía n.º 3 en mi bemol mayor, op. 55, "Eroica"',
      ca: 'Simfonia núm. 3 en mi bemoll major, op. 55, "Eroica"',
    });
  });

  it("deja igual un título que no es formulario", () => {
    expect(translateTitle("Turandot")).toBeNull();
  });

  it.each([
    "Sonata for Violin and Guitar in D major",
    "Concerto in D major, for 2 trumpets",
    "Symphony no. 5 in H major",
    "Piano Sonata no. 2 in B flat minor, op. 35, Funeral March",
    "Ave Maria",
    "Herr Jesu Christ, dich zu uns wend, BWV.655",
    "Symphony no. 5 in C sharp minor,",
    "",
  ])("si no entiende el título entero, no lo traduce: «%s»", (title) => {
    expect(translateTitle(title)).toBeNull();
  });
});
