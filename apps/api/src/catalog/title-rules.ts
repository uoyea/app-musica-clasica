/**
 * Reglas fijas para traducir los títulos formularios de Open Opus (specs/precarga-catalogo.md,
 * «Títulos y nombres»). Solo traducen un título si entienden **todas** sus partes: si queda una
 * sin entender, devuelven null y se usa el título original. Nunca queda nada a medio traducir.
 *
 * Forma de un título que entienden:
 *   FORMA [no. N] [in TONALIDAD] [for PLANTILLA] [in TONALIDAD]
 *     [, CATÁLOGO | , no. N | , "APODO" | , for PLANTILLA]...
 * o, en plural, «N FORMAS [for PLANTILLA]» con los mismos añadidos detrás de las comas.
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
  "Chamber Concerto": ["Concierto de cámara", "Concert de cambra"],
  "Double Violin Concerto": ["Concierto para dos violines", "Concert per a dos violins"],
  "Symphonie concertante": ["Sinfonía concertante", "Simfonia concertant"],
  Concertino: ["Concertino", "Concertino"],
  Capriccio: ["Capriccio", "Capriccio"],
  Sinfonietta: ["Sinfonietta", "Sinfonietta"],
  Berceuse: ["Berceuse", "Berceuse"],
  Pastorale: ["Pastoral", "Pastoral"],
  Notturno: ["Notturno", "Notturno"],
  Pavan: ["Pavana", "Pavana"],
  Galliard: ["Gallarda", "Gallarda"],
  "Pavan and Galliard": ["Pavana y gallarda", "Pavana i gallarda"],
  Duo: ["Dúo", "Duo"],
  Duet: ["Dúo", "Duo"],
  Music: ["Música", "Música"],
};

/** Las formas sin distinguir mayúsculas: «Symphonie Concertante» y «Symphonie concertante». */
const FORMS_BY_LOWER = new Map(
  Object.entries(FORMS).map(([key, pair]) => [key.toLowerCase(), pair]),
);

/**
 * La plantilla (lo que va tras «for»): instrumentos, voces y conjuntos, en minúsculas, en singular
 * y en plural. La lista es cerrada (specs/precarga-catalogo.md, «Títulos y nombres»).
 */
const SCORING: Record<string, Pair> = {
  violin: ["violín", "violí"],
  violins: ["violines", "violins"],
  viola: ["viola", "viola"],
  violas: ["violas", "violes"],
  cello: ["violonchelo", "violoncel"],
  cellos: ["violonchelos", "violoncels"],
  "double bass": ["contrabajo", "contrabaix"],
  "double basses": ["contrabajos", "contrabaixos"],
  piano: ["piano", "piano"],
  pianos: ["pianos", "pianos"],
  "piano 4-hands": ["piano a cuatro manos", "piano a quatre mans"],
  flute: ["flauta", "flauta"],
  flutes: ["flautas", "flautes"],
  oboe: ["oboe", "oboè"],
  oboes: ["oboes", "oboès"],
  clarinet: ["clarinete", "clarinet"],
  clarinets: ["clarinetes", "clarinets"],
  bassoon: ["fagot", "fagot"],
  bassoons: ["fagotes", "fagots"],
  horn: ["trompa", "trompa"],
  horns: ["trompas", "trompes"],
  trumpet: ["trompeta", "trompeta"],
  trumpets: ["trompetas", "trompetes"],
  trombone: ["trombón", "trombó"],
  trombones: ["trombones", "trombons"],
  organ: ["órgano", "orgue"],
  organs: ["órganos", "orgues"],
  harpsichord: ["clave", "clavicèmbal"],
  harpsichords: ["claves", "clavicèmbals"],
  keyboard: ["teclado", "teclat"],
  keyboards: ["teclados", "teclats"],
  guitar: ["guitarra", "guitarra"],
  guitars: ["guitarras", "guitarres"],
  recorder: ["flauta de pico", "flauta de bec"],
  recorders: ["flautas de pico", "flautes de bec"],
  harp: ["arpa", "arpa"],
  harps: ["arpas", "arpes"],
  lute: ["laúd", "llaüt"],
  lutes: ["laúdes", "llaüts"],
  "viola da gamba": ["viola da gamba", "viola da gamba"],
  "violas da gamba": ["violas da gamba", "violes da gamba"],
  violone: ["violone", "violone"],
  timpani: ["timbales", "timbales"],
  harmonium: ["armonio", "harmònium"],
  voice: ["voz", "veu"],
  voices: ["voces", "veus"],
  soprano: ["soprano", "soprano"],
  sopranos: ["sopranos", "sopranos"],
  "mezzo-soprano": ["mezzosoprano", "mezzosoprano"],
  "mezzo-sopranos": ["mezzosopranos", "mezzosopranos"],
  alto: ["contralto", "contralt"],
  altos: ["contraltos", "contralts"],
  tenor: ["tenor", "tenor"],
  tenors: ["tenores", "tenors"],
  baritone: ["barítono", "baríton"],
  baritones: ["barítonos", "barítons"],
  bass: ["bajo", "baix"],
  basses: ["bajos", "baixos"],
  soloists: ["solistas", "solistes"],
  chorus: ["coro", "cor"],
  choir: ["coro", "cor"],
  choruses: ["coros", "cors"],
  "male chorus": ["coro masculino", "cor masculí"],
  "male choir": ["coro masculino", "cor masculí"],
  "female chorus": ["coro femenino", "cor femení"],
  "female choir": ["coro femenino", "cor femení"],
  "mixed chorus": ["coro mixto", "cor mixt"],
  "mixed choir": ["coro mixto", "cor mixt"],
  orchestra: ["orquesta", "orquestra"],
  "string orchestra": ["orquesta de cuerda", "orquestra de corda"],
  "chamber orchestra": ["orquesta de cámara", "orquestra de cambra"],
  "chamber ensemble": ["conjunto de cámara", "conjunt de cambra"],
  "string quartet": ["cuarteto de cuerda", "quartet de corda"],
  strings: ["cuerdas", "corda"],
  continuo: ["continuo", "continu"],
  instruments: ["instrumentos", "instruments"],
  percussion: ["percusión", "percussió"],
};
/** «Solo» va detrás del instrumento y concuerda con él: violín solo, flauta sola. */
const SOLO: Pair = ["solo", "sol"];
const SOLO_FEMININE: Pair = ["sola", "sola"];
/** Los instrumentos femeninos de la lista, que lo son en los dos idiomas. */
const FEMININE = new Set([
  "viola",
  "flute",
  "horn",
  "trumpet",
  "guitar",
  "harp",
  "viola da gamba",
  "voice",
  "recorder",
]);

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
const KEY = String.raw`[A-G](?:[- ](?:flat|sharp))?(?: (?:major|minor))?`;
/** La plantilla puede ir antes o después de la tonalidad: «Sonata for Violin and Guitar in D major». */
const HEAD = new RegExp(
  String.raw`^(?<form>[A-Z][A-Za-z ]*?)(?: no\. ?(?<number>${NUMBER}))?(?: in (?<key>${KEY}))?(?: for (?<scoring>.+?))?(?: in (?<keyAfter>${KEY}))?$`,
);
const PLURAL_HEAD = new RegExp(
  String.raw`^(?<count>\d{1,3}) (?<form>[A-Z][A-Za-z ]*?)(?: for (?<scoring>.+))?$`,
);
/** Entre las partes de la plantilla: comas, «and» y «or». La coma de delante de «and» se quita. */
const SCORING_SEPARATOR = /,? (and|or) |, /g;
/** Lo mismo, sin captura, para separar las partes: split() metería lo capturado en el resultado. */
const SCORING_SPLIT = /,? (?:and|or) |, /;
/** Un segmento tras la coma que empieza la plantilla. */
const SCORING_START = /^for (?<scoring>.+)$/;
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
  for (let i = 0; i < rest.length; i++) {
    const segment = rest[i]!.trim();
    const scoring = SCORING_START.exec(segment)?.groups?.scoring;
    if (scoring !== undefined) {
      // La plantilla sigue en los segmentos siguientes mientras sean plantilla:
      // «for violin, strings and continuo, TWV.51:h2».
      let text = scoring;
      while (i + 1 < rest.length && translateScoring(`${text}, ${rest[i + 1]!.trim()}`) !== null) {
        text += `, ${rest[++i]!.trim()}`;
      }
      const translated = translateScoring(text);
      if (translated === null) return null;
      parts.push([`para ${translated[0]}`, `per a ${translated[1]}`]);
      continue;
    }
    const translated = translateSegment(segment);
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
    const result: Pair = [`${plural.count} ${form[0]}`, `${plural.count} ${form[1]}`];
    return plural.scoring === undefined ? result : withScoring(result, plural.scoring);
  }

  const groups = HEAD.exec(head)?.groups;
  if (groups === undefined) return null;
  const form = translateForm(groups.form!.trim());
  if (form === null) return null;

  let result: Pair = form;
  if (groups.number !== undefined) {
    result = [
      `${result[0]} ${NUMBER_LABEL[0]} ${groups.number}`,
      `${result[1]} ${NUMBER_LABEL[1]} ${groups.number}`,
    ];
  }
  if (groups.key !== undefined) result = withKey(result, groups.key);
  if (groups.scoring !== undefined) {
    const scored = withScoring(result, groups.scoring);
    if (scored === null) return null;
    result = scored;
  }
  if (groups.keyAfter !== undefined) {
    if (groups.key !== undefined) return null;
    result = withKey(result, groups.keyAfter);
  }
  return result;
}

function withKey([es, ca]: Pair, text: string): Pair {
  const key = translateKey(text);
  return [`${es} en ${key[0]}`, `${ca} en ${key[1]}`];
}

function withScoring([es, ca]: Pair, text: string): Pair | null {
  const scoring = translateScoring(text);
  if (scoring === null) return null;
  return [`${es} para ${scoring[0]}`, `${ca} per a ${scoring[1]}`];
}

/**
 * «violin, cello, and harpsichord» → «violín, violonchelo y clave» / «violí, violoncel i
 * clavicèmbal». null si alguna parte no está en la lista.
 */
function translateScoring(text: string): Pair | null {
  const items: Pair[] = [];
  for (const piece of text.split(SCORING_SPLIT)) {
    const item = translateScoringItem(piece);
    if (item === null) return null;
    items.push(item);
  }
  return joinScoring(text, items);
}

/** Vuelve a unir las partes con los separadores originales, ya traducidos. */
function joinScoring(text: string, items: Pair[]): Pair {
  const separators = [...text.matchAll(SCORING_SEPARATOR)].map((match) => match[1] ?? ",");
  let es = items[0]![0];
  let ca = items[0]![1];
  separators.forEach((separator, index) => {
    const [nextEs, nextCa] = items[index + 1]!;
    if (separator === ",") {
      es += `, ${nextEs}`;
      ca += `, ${nextCa}`;
    } else if (separator === "and") {
      // «y» pasa a «e» delante de i- o hi- (pero no de hie-).
      es += /^(i|hi(?!e))/i.test(nextEs) ? ` e ${nextEs}` : ` y ${nextEs}`;
      ca += ` i ${nextCa}`;
    } else {
      // «o» pasa a «u» delante de o- u ho-.
      es += /^h?o/i.test(nextEs) ? ` u ${nextEs}` : ` o ${nextEs}`;
      ca += ` o ${nextCa}`;
    }
  });
  return [es, ca];
}

/** «2 oboes», «solo violin», «cello solo», «string orchestra». */
function translateScoringItem(item: string): Pair | null {
  let words = item.trim().toLowerCase();
  let count = "";
  const counted = /^(\d{1,2}) (.+)$/.exec(words);
  if (counted !== null) {
    count = `${counted[1]} `;
    words = counted[2]!;
  }
  let solo = false;
  if (words.startsWith("solo ")) {
    solo = true;
    words = words.slice(5);
  } else if (words.endsWith(" solo")) {
    solo = true;
    words = words.slice(0, -5);
  }
  const pair = SCORING[words];
  if (pair === undefined) return null;
  const soloWord = FEMININE.has(words) ? SOLO_FEMININE : SOLO;
  const [es, ca] = solo ? [`${pair[0]} ${soloWord[0]}`, `${pair[1]} ${soloWord[1]}`] : pair;
  return [`${count}${es}`, `${count}${ca}`];
}

function translateForm(form: string): Pair | null {
  const exact = FORMS[form] ?? FORMS_BY_LOWER.get(form.toLowerCase());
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
