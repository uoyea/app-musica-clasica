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
    "Symphony no. 5 in H major",
    "Piano Sonata no. 2 in B flat minor, op. 35, Funeral March",
    "Ave Maria",
    "Herr Jesu Christ, dich zu uns wend, BWV.655",
    "Symphony no. 5 in C sharp minor,",
    "",
    "Concerto, for violin and celesta",
    "Music for strings, percussion and celesta",
    "Ave Maria, for chorus",
    "Sonata, for violin and band",
  ])("si no entiende el título entero, no lo traduce: «%s»", (title) => {
    expect(translateTitle(title)).toBeNull();
  });

  describe("plantilla", () => {
    it.each([
      // Los dos ejemplos de la spec.
      ["Sonata for violin and piano", "Sonata para violín y piano", "Sonata per a violí i piano"],
      [
        "Concerto in B minor, for violin, strings and continuo, TWV.51:h2",
        "Concierto en si menor, para violín, cuerdas y continuo, TWV.51:h2",
        "Concert en si menor, per a violí, corda i continu, TWV.51:h2",
      ],
      [
        "Sonata for Violin and Guitar in D major",
        "Sonata para violín y guitarra en re mayor",
        "Sonata per a violí i guitarra en re major",
      ],
      [
        "Concerto in D major, for 2 trumpets",
        "Concierto en re mayor, para 2 trompetas",
        "Concert en re major, per a 2 trompetes",
      ],
      [
        "Sonata no. 6 in A major, for violin, cello, and harpsichord",
        "Sonata n.º 6 en la mayor, para violín, violonchelo y clave",
        "Sonata núm. 6 en la major, per a violí, violoncel i clavicèmbal",
      ],
      [
        "Mass in C major, for soloists, chorus and orchestra",
        "Misa en do mayor, para solistas, coro y orquesta",
        "Missa en do major, per a solistes, cor i orquestra",
      ],
      [
        "3 Pieces for violin and piano, op. 7",
        "3 piezas para violín y piano, op. 7",
        "3 peces per a violí i piano, op. 7",
      ],
      [
        "Concerto for 2 Oboes in D minor",
        "Concierto para 2 oboes en re menor",
        "Concert per a 2 oboès en re menor",
      ],
      [
        "Divertimento in E flat major, for 2 oboes, 2 horns and strings, Hob.II:21",
        "Divertimento en mi bemol mayor, para 2 oboes, 2 trompas y cuerdas, Hob.II:21",
        "Divertimento en mi bemoll major, per a 2 oboès, 2 trompes i corda, Hob.II:21",
      ],
      [
        "Suite, for viola da gamba and continuo",
        "Suite, para viola da gamba y continuo",
        "Suite, per a viola da gamba i continu",
      ],
      [
        "Sonata, for double bass and piano",
        "Sonata, para contrabajo y piano",
        "Sonata, per a contrabaix i piano",
      ],
      [
        "Mass, for male chorus and organ",
        "Misa, para coro masculino y órgano",
        "Missa, per a cor masculí i orgue",
      ],
      [
        "Overture, for chamber orchestra",
        "Obertura, para orquesta de cámara",
        "Obertura, per a orquestra de cambra",
      ],
      [
        "Cantata, for mezzo-soprano, alto, tenor, baritone and bass",
        "Cantata, para mezzosoprano, contralto, tenor, barítono y bajo",
        "Cantata, per a mezzosoprano, contralt, tenor, baríton i baix",
      ],
    ])("«%s»", (title, es, ca) => {
      expect(translateTitle(title)).toEqual({ es, ca });
    });

    it("pone «solo» detrás del instrumento", () => {
      expect(translateTitle("Sonata for solo violin")).toEqual({
        es: "Sonata para violín solo",
        ca: "Sonata per a violí sol",
      });
      expect(translateTitle("Suite, for cello solo")).toEqual({
        es: "Suite, para violonchelo solo",
        ca: "Suite, per a violoncel sol",
      });
    });

    it("hace concordar «solo» con un instrumento femenino", () => {
      expect(translateTitle("Partita in A minor, for solo flute, BWV.1013")).toEqual({
        es: "Partita en la menor, para flauta sola, BWV.1013",
        ca: "Partita en la menor, per a flauta sola, BWV.1013",
      });
      expect(translateTitle("Sonata for Viola Solo")).toEqual({
        es: "Sonata para viola sola",
        ca: "Sonata per a viola sola",
      });
    });

    it("traduce «piano 4-hands»", () => {
      expect(translateTitle("Sonata in C major, for piano 4-hands")).toEqual({
        es: "Sonata en do mayor, para piano a cuatro manos",
        ca: "Sonata en do major, per a piano a quatre mans",
      });
    });

    it("usa «e» y «u» en castellano cuando toca", () => {
      expect(translateTitle("Concerto, for violin and instruments")).toEqual({
        es: "Concierto, para violín e instrumentos",
        ca: "Concert, per a violí i instruments",
      });
      expect(translateTitle("Sonata, for flute or oboe")).toEqual({
        es: "Sonata, para flauta u oboe",
        ca: "Sonata, per a flauta o oboè",
      });
      expect(translateTitle("Sonata, for violin or piano")).toEqual({
        es: "Sonata, para violín o piano",
        ca: "Sonata, per a violí o piano",
      });
    });

    it("deja la plantilla tras una coma solo hasta lo que no es plantilla", () => {
      expect(translateTitle('Sonata, for violin and piano, op. 5, "Spring"')).toEqual({
        es: 'Sonata, para violín y piano, op. 5, "Spring"',
        ca: 'Sonata, per a violí i piano, op. 5, "Spring"',
      });
    });
  });

  describe("formas nuevas", () => {
    it.each([
      ["Chamber Concerto no. 2", "Concierto de cámara n.º 2", "Concert de cambra núm. 2"],
      [
        "Double Violin Concerto in D minor, BWV.1043",
        "Concierto para dos violines en re menor, BWV.1043",
        "Concert per a dos violins en re menor, BWV.1043",
      ],
      [
        "Symphonie concertante in E flat major, K.364",
        "Sinfonía concertante en mi bemol mayor, K.364",
        "Simfonia concertant en mi bemoll major, K.364",
      ],
      ["Concertino in G major", "Concertino en sol mayor", "Concertino en sol major"],
      ["Capriccio, op. 76", "Capriccio, op. 76", "Capriccio, op. 76"],
      ["Sinfonietta, op. 60", "Sinfonietta, op. 60", "Sinfonietta, op. 60"],
      [
        "Berceuse in D flat major, op. 57",
        "Berceuse en re bemol mayor, op. 57",
        "Berceuse en re bemoll major, op. 57",
      ],
      [
        "Pastorale in F major, BWV.590",
        "Pastoral en fa mayor, BWV.590",
        "Pastoral en fa major, BWV.590",
      ],
      [
        "Notturno in E flat major, D.897",
        "Notturno en mi bemol mayor, D.897",
        "Notturno en mi bemoll major, D.897",
      ],
      ["Pavan", "Pavana", "Pavana"],
      ["Galliard no. 3", "Gallarda n.º 3", "Gallarda núm. 3"],
      [
        "Pavan and Galliard in G minor",
        "Pavana y gallarda en sol menor",
        "Pavana i gallarda en sol menor",
      ],
      ["Duo for violin and viola", "Dúo para violín y viola", "Duo per a violí i viola"],
      ["Duet in C major", "Dúo en do mayor", "Duo en do major"],
      [
        "Music for string orchestra",
        "Música para orquesta de cuerda",
        "Música per a orquestra de corda",
      ],
    ])("«%s»", (title, es, ca) => {
      expect(translateTitle(title)).toEqual({ es, ca });
    });
  });
});
