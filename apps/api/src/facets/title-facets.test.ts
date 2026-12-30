import { describe, expect, it } from "vitest";
import { titleFacets } from "./title-facets.js";

const facets = (title: string) => {
  const result = titleFacets(title);
  return { form: result.form, scoring: [...result.scoring].sort() };
};

describe("facetas del título", () => {
  it("la plantilla escrita con «for» y la forma", () => {
    expect(facets("Sonata for violin and piano in A major")).toEqual({
      form: "SONATA",
      scoring: ["PIANO", "VIOLIN"],
    });
    expect(facets("Concerto in B minor, for violin, strings and continuo, TWV.51:h2")).toEqual({
      form: "CONCERTO",
      scoring: ["CONTINUO", "STRINGS", "VIOLIN"],
    });
  });

  it("las formas que implican una plantilla la dan", () => {
    expect(facets("Symphony no. 5 in C minor")).toEqual({
      form: "SYMPHONY",
      scoring: ["ORCHESTRA"],
    });
    expect(facets("String Quartet no. 14 in C-sharp minor, op. 131")).toEqual({
      form: "QUARTET",
      scoring: ["STRING_QUARTET"],
    });
    expect(facets("Piano Trio no. 1 in D minor, op. 49")).toEqual({
      form: "TRIO",
      scoring: ["CELLO", "PIANO", "VIOLIN"],
    });
    expect(facets("Mass in B minor, BWV 232")).toEqual({ form: "MASS", scoring: ["CHOIR"] });
    expect(facets("Requiem in D minor, K. 626")).toEqual({ form: "REQUIEM", scoring: ["CHOIR"] });
  });

  it("el instrumento delante de la forma", () => {
    expect(facets('Piano Sonata no. 14 in C-sharp minor, op. 27 no. 2, "Moonlight"')).toEqual({
      form: "SONATA",
      scoring: ["PIANO"],
    });
    expect(facets("Violin Concerto in D major, op. 61")).toEqual({
      form: "CONCERTO",
      scoring: ["VIOLIN"],
    });
  });

  it("una forma que no implica nada claro no da plantilla", () => {
    expect(facets("Sonata in D major")).toEqual({ form: "SONATA", scoring: [] });
    expect(facets("Concerto in A minor")).toEqual({ form: "CONCERTO", scoring: [] });
  });

  it("los plurales con su número, las variantes y los apodos", () => {
    expect(facets("3 Songs for voice and piano, op. 7")).toEqual({
      form: "SONG",
      scoring: ["PIANO", "VOICE"],
    });
    expect(facets("Notturno in E-flat major")).toEqual({ form: "NOCTURNE", scoring: [] });
    expect(facets("Prelude and Fugue in C major, BWV 846")).toEqual({ form: "FUGUE", scoring: [] });
    expect(facets("24 Preludes, op. 28")).toEqual({ form: "PRELUDE", scoring: [] });
  });

  it("los números, «solo», las cuatro manos y la banda", () => {
    expect(facets("Sonata for 2 pianos in D major")).toEqual({
      form: "SONATA",
      scoring: ["PIANO"],
    });
    expect(facets("Partita for solo violin no. 2")).toEqual({
      form: "PARTITA",
      scoring: ["VIOLIN"],
    });
    expect(facets("Sonata for piano 4-hands in C major")).toEqual({
      form: "SONATA",
      scoring: ["PIANO"],
    });
    expect(facets("Concertino for piano and wind band")).toEqual({
      form: "CONCERTINO",
      scoring: ["PIANO", "WIND_BAND"],
    });
    expect(facets("Suite for band")).toEqual({ form: "SUITE", scoring: ["WIND_BAND"] });
  });

  it("un segundo «for», las cantidades en palabras y los coros dobles", () => {
    expect(facets("Fanfare for Louis, for 2 trumpets")).toEqual({
      form: null,
      scoring: ["TRUMPET"],
    });
    expect(facets("Sonata for double bass and piano")).toEqual({
      form: "SONATA",
      scoring: ["DOUBLE_BASS", "PIANO"],
    });
    expect(facets("Castilla, for two guitars")).toEqual({ form: null, scoring: ["GUITAR"] });
    expect(facets("Dies irae for 4 Vocal Soloists and Double Chorus, W E12")).toEqual({
      form: null,
      scoring: ["CHOIR", "SOLOISTS"],
    });
  });

  it("de una plantilla con palabras desconocidas, solo entra lo que está en la lista", () => {
    expect(facets("Concerto for piano and wind instruments")).toEqual({
      form: "CONCERTO",
      scoring: ["PIANO"],
    });
  });

  it("las indicaciones de tempo no son forma, pero su plantilla sí cuenta", () => {
    expect(facets("Adagio for Strings")).toEqual({ form: null, scoring: ["STRINGS"] });
  });

  it("un título con nombre propio no da nada, ni una forma seguida de otra cosa", () => {
    expect(facets("Symphonie fantastique")).toEqual({ form: null, scoring: [] });
    expect(facets("Fantasia on a Theme by Thomas Tallis")).toEqual({ form: null, scoring: [] });
    expect(facets("The Art of Fugue")).toEqual({ form: null, scoring: [] });
  });
});
