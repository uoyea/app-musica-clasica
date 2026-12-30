import type { Form, Scoring } from "@music/schemas";

/**
 * Facetas del título, sin IA (specs/facetas.md, «De dónde sale cada faceta»): la forma con la que
 * empieza, la plantilla que sigue a «for» y la que implica la forma. Usa las mismas palabras que
 * las reglas de títulos de la precarga.
 */

export interface TitleFacets {
  form: Form | null;
  scoring: Scoring[];
}

/** Instrumentos, voces y conjuntos, en inglés y en singular: los plurales se aceptan solos. */
const SCORING_WORDS: Record<string, Scoring> = {
  piano: "PIANO",
  pianoforte: "PIANO",
  fortepiano: "PIANO",
  harpsichord: "HARPSICHORD",
  organ: "ORGAN",
  keyboard: "KEYBOARD",
  harmonium: "HARMONIUM",
  violin: "VIOLIN",
  viola: "VIOLA",
  cello: "CELLO",
  violoncello: "CELLO",
  "double bass": "DOUBLE_BASS",
  "viola da gamba": "VIOLA_DA_GAMBA",
  violone: "VIOLONE",
  guitar: "GUITAR",
  lute: "LUTE",
  harp: "HARP",
  flute: "FLUTE",
  recorder: "RECORDER",
  oboe: "OBOE",
  clarinet: "CLARINET",
  bassoon: "BASSOON",
  horn: "HORN",
  trumpet: "TRUMPET",
  trombone: "TROMBONE",
  timpani: "TIMPANI",
  percussion: "PERCUSSION",
  voice: "VOICE",
  soprano: "SOPRANO",
  "mezzo-soprano": "MEZZO_SOPRANO",
  alto: "CONTRALTO",
  contralto: "CONTRALTO",
  tenor: "TENOR",
  baritone: "BARITONE",
  bass: "BASS",
  soloist: "SOLOISTS",
  "vocal soloist": "SOLOISTS",
  chorus: "CHOIR",
  choir: "CHOIR",
  "male chorus": "CHOIR",
  "male choir": "CHOIR",
  "female chorus": "CHOIR",
  "female choir": "CHOIR",
  "mixed chorus": "CHOIR",
  "mixed choir": "CHOIR",
  orchestra: "ORCHESTRA",
  "string orchestra": "STRING_ORCHESTRA",
  "chamber orchestra": "CHAMBER_ORCHESTRA",
  "chamber ensemble": "CHAMBER_ENSEMBLE",
  "string quartet": "STRING_QUARTET",
  strings: "STRINGS",
  continuo: "CONTINUO",
  "basso continuo": "CONTINUO",
  band: "WIND_BAND",
  "wind band": "WIND_BAND",
  "wind ensemble": "WIND_BAND",
  "concert band": "WIND_BAND",
  "symphonic band": "WIND_BAND",
  "military band": "WIND_BAND",
};

const lookup = (word: string): Scoring | undefined =>
  SCORING_WORDS[word] ??
  SCORING_WORDS[word.replace(/s$/, "")] ??
  SCORING_WORDS[word.replace(/es$/, "")];

function scoringWord(piece: string): Scoring | undefined {
  const word = piece
    .replace(/\s+(?:no\.?\s*\d|op\.?\s*\d|[A-Z]{1,6}[.\s]?\s?\d).*$/, "")
    .toLowerCase()
    .replace(/^for\s+/, "")
    .replace(/^(?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+/, "")
    .replace(/^solo\s+|\s+solo$/, "")
    .replace(/\s+(?:4|four)[- ]hands?$/, "")
    .trim();
  // «Double bass» es el contrabajo; «double chorus», un coro.
  return lookup(word) ?? lookup(word.replace(/^double\s+/, ""));
}

interface FormEntry {
  form: Form;
  /** La plantilla que implica la forma (tabla cerrada de la spec). */
  scoring?: Scoring[];
}

/** Las formas de las reglas de títulos que son forma musical, en singular y en plural. */
const FORM_PHRASES: Record<string, FormEntry> = {
  symphony: { form: "SYMPHONY", scoring: ["ORCHESTRA"] },
  symphonies: { form: "SYMPHONY", scoring: ["ORCHESTRA"] },
  sinfonia: { form: "SYMPHONY" },
  sinfonietta: { form: "SINFONIETTA", scoring: ["ORCHESTRA"] },
  "symphonie concertante": { form: "SYMPHONIE_CONCERTANTE", scoring: ["ORCHESTRA"] },
  concerto: { form: "CONCERTO" },
  concertos: { form: "CONCERTO" },
  "concerto grosso": { form: "CONCERTO_GROSSO" },
  "concerti grossi": { form: "CONCERTO_GROSSO" },
  "concerto for strings": { form: "CONCERTO", scoring: ["STRINGS"] },
  "double concerto": { form: "CONCERTO" },
  "chamber concerto": { form: "CONCERTO" },
  "double violin concerto": { form: "CONCERTO", scoring: ["VIOLIN"] },
  concertino: { form: "CONCERTINO" },
  sonata: { form: "SONATA" },
  sonatas: { form: "SONATA" },
  sonatina: { form: "SONATINA" },
  "trio sonata": { form: "TRIO_SONATA" },
  duo: { form: "DUO" },
  duet: { form: "DUO" },
  trio: { form: "TRIO" },
  "string trio": { form: "TRIO", scoring: ["VIOLIN", "VIOLA", "CELLO"] },
  "piano trio": { form: "TRIO", scoring: ["PIANO", "VIOLIN", "CELLO"] },
  "keyboard trio": { form: "TRIO", scoring: ["KEYBOARD", "VIOLIN", "CELLO"] },
  "flute trio": { form: "TRIO", scoring: ["FLUTE"] },
  quartet: { form: "QUARTET" },
  "string quartet": { form: "QUARTET", scoring: ["STRING_QUARTET"] },
  "string quartets": { form: "QUARTET", scoring: ["STRING_QUARTET"] },
  "piano quartet": { form: "QUARTET", scoring: ["PIANO", "VIOLIN", "VIOLA", "CELLO"] },
  "flute quartet": { form: "QUARTET", scoring: ["FLUTE", "VIOLIN", "VIOLA", "CELLO"] },
  quintet: { form: "QUINTET" },
  "string quintet": { form: "QUINTET", scoring: ["VIOLIN", "VIOLA", "CELLO"] },
  "piano quintet": { form: "QUINTET", scoring: ["PIANO", "STRING_QUARTET"] },
  sextet: { form: "SEXTET" },
  suite: { form: "SUITE" },
  suites: { form: "SUITE" },
  partita: { form: "PARTITA" },
  partitas: { form: "PARTITA" },
  prelude: { form: "PRELUDE" },
  preludes: { form: "PRELUDE" },
  fugue: { form: "FUGUE" },
  "prelude and fugue": { form: "FUGUE" },
  fantasia: { form: "FANTASIA" },
  fantasy: { form: "FANTASIA" },
  toccata: { form: "TOCCATA" },
  overture: { form: "OVERTURE" },
  divertimento: { form: "DIVERTIMENTO" },
  serenade: { form: "SERENADE" },
  nocturne: { form: "NOCTURNE" },
  nocturnes: { form: "NOCTURNE" },
  notturno: { form: "NOCTURNE" },
  scherzo: { form: "SCHERZO" },
  waltz: { form: "WALTZ" },
  waltzes: { form: "WALTZ" },
  march: { form: "MARCH" },
  rondo: { form: "RONDO" },
  mazurka: { form: "MAZURKA" },
  mazurkas: { form: "MAZURKA" },
  minuet: { form: "MINUET" },
  minuets: { form: "MINUET" },
  polonaise: { form: "POLONAISE" },
  "german dances": { form: "DANCE" },
  romance: { form: "ROMANCE" },
  romances: { form: "ROMANCE" },
  impromptu: { form: "IMPROMPTU" },
  impromptus: { form: "IMPROMPTU" },
  ballade: { form: "BALLADE" },
  barcarolle: { form: "BARCAROLLE" },
  chaconne: { form: "CHACONNE" },
  elegy: { form: "ELEGY" },
  bagatelle: { form: "BAGATELLE" },
  bagatelles: { form: "BAGATELLE" },
  study: { form: "ETUDE" },
  studies: { form: "ETUDE" },
  etude: { form: "ETUDE" },
  etudes: { form: "ETUDE" },
  variations: { form: "VARIATIONS" },
  "theme and variations": { form: "VARIATIONS" },
  capriccio: { form: "CAPRICCIO" },
  berceuse: { form: "BERCEUSE" },
  pastorale: { form: "PASTORALE" },
  pavan: { form: "PAVAN" },
  "pavan and galliard": { form: "PAVAN" },
  galliard: { form: "GALLIARD" },
  mass: { form: "MASS", scoring: ["CHOIR"] },
  requiem: { form: "REQUIEM", scoring: ["CHOIR"] },
  cantata: { form: "CANTATA" },
  songs: { form: "SONG", scoring: ["VOICE"] },
  lieder: { form: "SONG", scoring: ["VOICE"] },
};

/** «INSTRUMENTO Sonata», «INSTRUMENTO Concerto» y «INSTRUMENTO Suite», como en las reglas. */
const INSTRUMENT_FORMS: Record<string, Form> = {
  sonata: "SONATA",
  concerto: "CONCERTO",
  suite: "SUITE",
};
for (const [word, scoring] of Object.entries(SCORING_WORDS)) {
  for (const [name, form] of Object.entries(INSTRUMENT_FORMS)) {
    FORM_PHRASES[`${word} ${name}`] ??= { form, scoring: [scoring] };
    FORM_PHRASES[`${word} ${name}s`] ??= { form, scoring: [scoring] };
  }
}

const PHRASES_LONGEST_FIRST = Object.keys(FORM_PHRASES).sort((a, b) => b.length - a.length);

/**
 * Lo que puede seguir a la forma para que lo sea de verdad: nada, una coma, un número, la
 * tonalidad, la plantilla, un número de catálogo, un apodo o un paréntesis. «Fantasia on a Theme»
 * no es una fantasía con forma reconocible: no se adivina.
 */
const AFTER_FORM =
  /^(?:$|[,("]|\s+(?:no\.?\s*\d|nos?\.|in\s|for\s|op\.?|\d|"|\(|[A-Z]{1,6}[.\s]?\s?\d))/i;

function formAtStart(title: string): FormEntry | null {
  const text = title.replace(/^\d{1,3}\s+/, "");
  const lower = text.toLowerCase();
  for (const phrase of PHRASES_LONGEST_FIRST) {
    if (lower.startsWith(phrase) && AFTER_FORM.test(text.slice(phrase.length))) {
      return FORM_PHRASES[phrase]!;
    }
  }
  return null;
}

/** La plantilla tras «for»: cada parte que está en la lista, hasta la tonalidad. */
function scoringAfterFor(title: string): Scoring[] {
  const match = /\bfor\s+(.+)$/i.exec(title);
  if (match === null) return [];
  const pieces = match[1]!
    .replace(/\s+in\s+[A-G](?:[- ](?:flat|sharp))?(?:\s+(?:major|minor))?\b.*$/i, "")
    .split(/,|\s+and\s+|\s+or\s+|\s*&\s*/i);
  return pieces.flatMap((piece) => {
    const scoring = scoringWord(piece.trim());
    return scoring === undefined ? [] : [scoring];
  });
}

export function titleFacets(title: string): TitleFacets {
  const entry = formAtStart(title.trim());
  const scoring = new Set<Scoring>([...(entry?.scoring ?? []), ...scoringAfterFor(title)]);
  return { form: entry?.form ?? null, scoring: [...scoring] };
}
