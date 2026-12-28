/**
 * Reglas fijas para traducir los títulos formularios de Open Opus (specs/precarga-catalogo.md,
 * «Títulos y nombres»). Solo traducen un título si entienden **todas** sus partes: si queda una
 * sin entender, devuelven null y se usa el título original. Nunca queda nada a medio traducir.
 *
 * Forma de un título que entienden:
 *   FORMA [no. N] [in TONALIDAD] [, CATÁLOGO | , no. N | , "APODO"]...
 * o, en plural, «N FORMAS» con los mismos añadidos detrás de las comas.
 */

export interface TranslatedTitle {
  es: string;
  ca: string;
}

type Pair = readonly [es: string, ca: string];

const INSTRUMENTS: Record<string, Pair> = {
  Violin: ["violín", "violí"],
  Viola: ["viola", "viola"],
  Cello: ["violonchelo", "violoncel"],
  Piano: ["piano", "piano"],
  Flute: ["flauta", "flauta"],
  Oboe: ["oboe", "oboè"],
  Clarinet: ["clarinete", "clarinet"],
  Bassoon: ["fagot", "fagot"],
  Horn: ["trompa", "trompa"],
  Trumpet: ["trompeta", "trompeta"],
  Organ: ["órgano", "orgue"],
  Harpsichord: ["clave", "clavicèmbal"],
  Keyboard: ["teclado", "teclat"],
  Guitar: ["guitarra", "guitarra"],
  Recorder: ["flauta de pico", "flauta de bec"],
};

/** Formas en singular. Las que se escriben igual en los tres idiomas también cuentan. */
const FORMS: Record<string, Pair> = {
  Symphony: ["Sinfonía", "Simfonia"],
  Sinfonia: ["Sinfonía", "Simfonia"],
  Sonata: ["Sonata", "Sonata"],
  Sonatina: ["Sonatina", "Sonatina"],
  Concerto: ["Concierto", "Concert"],
  "Concerto Grosso": ["Concerto grosso", "Concerto grosso"],
  "Concerto for Strings": ["Concierto para cuerdas", "Concert per a corda"],
  "Double Concerto": ["Doble concierto", "Doble concert"],
  "String Quartet": ["Cuarteto de cuerda", "Quartet de corda"],
  "String Quintet": ["Quinteto de cuerda", "Quintet de corda"],
  "String Trio": ["Trío de cuerda", "Trio de corda"],
  "Piano Trio": ["Trío con piano", "Trio amb piano"],
  "Piano Quartet": ["Cuarteto con piano", "Quartet amb piano"],
  "Piano Quintet": ["Quinteto con piano", "Quintet amb piano"],
  "Keyboard Trio": ["Trío con teclado", "Trio amb teclat"],
  "Flute Quartet": ["Cuarteto con flauta", "Quartet amb flauta"],
  "Flute Trio": ["Trío con flauta", "Trio amb flauta"],
  "Trio Sonata": ["Sonata en trío", "Sonata en trio"],
  Trio: ["Trío", "Trio"],
  Quartet: ["Cuarteto", "Quartet"],
  Quintet: ["Quinteto", "Quintet"],
  Sextet: ["Sexteto", "Sextet"],
  Suite: ["Suite", "Suite"],
  Partita: ["Partita", "Partita"],
  Fugue: ["Fuga", "Fuga"],
  Prelude: ["Preludio", "Preludi"],
  "Prelude and Fugue": ["Preludio y fuga", "Preludi i fuga"],
  Fantasia: ["Fantasía", "Fantasia"],
  Fantasy: ["Fantasía", "Fantasia"],
  Overture: ["Obertura", "Obertura"],
  Toccata: ["Tocata", "Tocata"],
  Divertimento: ["Divertimento", "Divertimento"],
  Serenade: ["Serenata", "Serenata"],
  Nocturne: ["Nocturno", "Nocturn"],
  Scherzo: ["Scherzo", "Scherzo"],
  Waltz: ["Vals", "Vals"],
  March: ["Marcha", "Marxa"],
  Rondo: ["Rondó", "Rondó"],
  Mazurka: ["Mazurca", "Masurca"],
  Minuet: ["Minueto", "Minuet"],
  Polonaise: ["Polonesa", "Polonesa"],
  Romance: ["Romanza", "Romança"],
  Impromptu: ["Impromptu", "Impromptu"],
  Ballade: ["Balada", "Balada"],
  Barcarolle: ["Barcarola", "Barcarola"],
  Chaconne: ["Chacona", "Chacona"],
  Elegy: ["Elegía", "Elegia"],
  Bagatelle: ["Bagatela", "Bagatel·la"],
  Study: ["Estudio", "Estudi"],
  Etude: ["Estudio", "Estudi"],
  Variations: ["Variaciones", "Variacions"],
  "Theme and Variations": ["Tema y variaciones", "Tema i variacions"],
  Mass: ["Misa", "Missa"],
  Requiem: ["Réquiem", "Rèquiem"],
  Cantata: ["Cantata", "Cantata"],
  Adagio: ["Adagio", "Adagio"],
  Allegro: ["Allegro", "Allegro"],
  Allegretto: ["Allegretto", "Allegretto"],
  Andante: ["Andante", "Andante"],
  Andantino: ["Andantino", "Andantino"],
  Largo: ["Largo", "Largo"],
};

/** «INSTRUMENTO Sonata» y «INSTRUMENTO Concerto»: Sonata para violín, Concert per a violí. */
const INSTRUMENT_FORMS: Record<string, Pair> = {
  Sonata: ["Sonata", "Sonata"],
  Concerto: ["Concierto", "Concert"],
  Suite: ["Suite", "Suite"],
};

/** Formas en plural, con su número delante: «3 Songs». */
const PLURAL_FORMS: Record<string, Pair> = {
  Songs: ["canciones", "cançons"],
  Pieces: ["piezas", "peces"],
  "Lyric Pieces": ["piezas líricas", "peces líriques"],
  Preludes: ["preludios", "preludis"],
  Lieder: ["lieder", "lieder"],
  Etudes: ["estudios", "estudis"],
  Studies: ["estudios", "estudis"],
  Romances: ["romanzas", "romances"],
  Sonatas: ["sonatas", "sonates"],
  Waltzes: ["valses", "valsos"],
  Mazurkas: ["mazurcas", "masurques"],
  Nocturnes: ["nocturnos", "nocturns"],
  Impromptus: ["impromptus", "impromptus"],
  Minuets: ["minuetos", "minuets"],
  Bagatelles: ["bagatelas", "bagatel·les"],
  "German Dances": ["danzas alemanas", "danses alemanyes"],
};

const NOTES: Record<string, Pair> = {
  C: ["do", "do"],
  D: ["re", "re"],
  E: ["mi", "mi"],
  F: ["fa", "fa"],
  G: ["sol", "sol"],
  A: ["la", "la"],
  B: ["si", "si"],
};
const ACCIDENTALS: Record<string, Pair> = {
  flat: ["bemol", "bemoll"],
  sharp: ["sostenido", "sostingut"],
};
const MODES: Record<string, Pair> = {
  major: ["mayor", "major"],
  minor: ["menor", "menor"],
};

const NUMBER_LABEL: Pair = ["n.º", "núm."];

/** Un número como los de Open Opus: 5, 5a, 12b. */
const NUMBER = String.raw`\d{1,4}[a-z]?`;
const HEAD = new RegExp(
  String.raw`^(?<form>[A-Z][A-Za-z ]*?)(?: no\. ?(?<number>${NUMBER}))?(?: in (?<key>[A-G](?:[- ](?:flat|sharp))?(?: (?:major|minor))?))?$`,
);
const PLURAL_HEAD = new RegExp(String.raw`^(?<count>\d{1,3}) (?<form>[A-Z][A-Za-z ]*)$`);
/**
 * Un catálogo: op. 4, K.249, BWV.841-843, TWV.40:118-23, WoO 121, T.114 bis, op. 27 no. 2, y los
 * de Haydn, que empiezan por un número romano: Hob.XVI:52.
 */
const CATALOG = new RegExp(
  String.raw`^(?:op\.|Op\.|[A-Z][A-Za-z]{0,5}\.?) ?(?:\d|[IVXLC]{1,6}[.:]\d)[\w.:/-]*(?: bis)?(?: no\. ?${NUMBER})?$`,
);
const LOOSE_NUMBER = new RegExp(String.raw`^no\. ?(?<number>${NUMBER})$`);
/** Un apodo entre comillas, que se conserva como viene. */
const NICKNAME = /^(?:"[^"]+"|“[^”]+”)$/;

/** «Symphony no. 5 in C sharp minor» → «Sinfonía n.º 5 en do sostenido menor». */
export function translateTitle(title: string): TranslatedTitle | null {
  const [head, ...rest] = title.trim().split(", ");
  if (head === undefined || head === "") return null;

  const start = translateHead(head);
  if (start === null) return null;

  const parts: Pair[] = [start];
  for (const segment of rest) {
    const translated = translateSegment(segment.trim());
    if (translated === null) return null;
    parts.push(translated);
  }
  return {
    es: parts.map(([es]) => es).join(", "),
    ca: parts.map(([, ca]) => ca).join(", "),
  };
}

function translateHead(head: string): Pair | null {
  const plural = PLURAL_HEAD.exec(head)?.groups;
  if (plural !== undefined) {
    const form = PLURAL_FORMS[plural.form!];
    if (form === undefined) return null;
    return [`${plural.count} ${form[0]}`, `${plural.count} ${form[1]}`];
  }

  const groups = HEAD.exec(head)?.groups;
  if (groups === undefined) return null;
  const form = translateForm(groups.form!.trim());
  if (form === null) return null;

  let [es, ca] = form;
  if (groups.number !== undefined) {
    es += ` ${NUMBER_LABEL[0]} ${groups.number}`;
    ca += ` ${NUMBER_LABEL[1]} ${groups.number}`;
  }
  if (groups.key !== undefined) {
    const key = translateKey(groups.key);
    es += ` en ${key[0]}`;
    ca += ` en ${key[1]}`;
  }
  return [es, ca];
}

function translateForm(form: string): Pair | null {
  const exact = FORMS[form];
  if (exact !== undefined) return exact;

  const words = form.split(" ");
  const last = words.pop();
  const instrument = INSTRUMENTS[words.join(" ")];
  const kind = last === undefined ? undefined : INSTRUMENT_FORMS[last];
  if (instrument === undefined || kind === undefined) return null;
  return [`${kind[0]} para ${instrument[0]}`, `${kind[1]} per a ${instrument[1]}`];
}

/** La expresión regular ya garantiza que cada parte existe en las tablas. */
function translateKey(key: string): Pair {
  const [note, ...others] = key.split(/[- ]/);
  const words: Pair[] = [NOTES[note!]!];
  for (const word of others) words.push((ACCIDENTALS[word] ?? MODES[word])!);
  return [words.map(([es]) => es).join(" "), words.map(([, ca]) => ca).join(" ")];
}

function translateSegment(segment: string): Pair | null {
  if (NICKNAME.test(segment)) return [segment, segment];
  const loose = LOOSE_NUMBER.exec(segment)?.groups;
  if (loose !== undefined) {
    return [`${NUMBER_LABEL[0]} ${loose.number}`, `${NUMBER_LABEL[1]} ${loose.number}`];
  }
  if (CATALOG.test(segment)) {
    return [
      segment.replace(/\bno\. ?/, `${NUMBER_LABEL[0]} `),
      segment.replace(/\bno\. ?/, `${NUMBER_LABEL[1]} `),
    ];
  }
  return null;
}
