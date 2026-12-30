import type { Epoch, Facet, Form, Genre, Scoring } from "@music/schemas";

/**
 * Las palabras del buscador que son facetas (specs/facetas.md, «Buscar con facetas»): un
 * diccionario cerrado en castellano, catalán e inglés, sin IA. Se convierten solas en filtros
 * (decidido con el autor el 2026-12-30) y la persona puede quitarlos.
 *
 * Las expresiones se escriben sin acentos y en singular: los plurales en -s y -es se aceptan solos.
 * «Clásico», «clàssic» y «classical» no están: casi siempre quieren decir «música clásica» en
 * general, no el clasicismo.
 */
const SCORING: Record<Scoring, string[]> = {
  PIANO: ["piano", "pianoforte"],
  HARPSICHORD: ["clave", "clavecin", "clavicembalo", "clavicembal", "harpsichord"],
  ORGAN: ["organo", "orgue", "organ"],
  KEYBOARD: ["teclado", "teclat", "keyboard"],
  HARMONIUM: ["armonio", "harmonium"],
  VIOLIN: ["violin", "violi"],
  VIOLA: ["viola"],
  CELLO: ["violonchelo", "violoncelo", "chelo", "violoncel", "cello"],
  DOUBLE_BASS: ["contrabajo", "contrabaix", "double bass"],
  VIOLA_DA_GAMBA: ["viola da gamba", "viola de gamba"],
  VIOLONE: ["violone"],
  GUITAR: ["guitarra", "guitar"],
  LUTE: ["laud", "llaut", "lute"],
  HARP: ["arpa", "harp"],
  FLUTE: ["flauta", "flute"],
  RECORDER: ["flauta de pico", "flauta dulce", "flauta de bec", "recorder"],
  OBOE: ["oboe"],
  CLARINET: ["clarinete", "clarinet"],
  BASSOON: ["fagot", "bassoon"],
  HORN: ["trompa", "horn"],
  TRUMPET: ["trompeta", "trumpet"],
  TROMBONE: ["trombon", "trombo", "trombone"],
  TIMPANI: ["timbal", "timbales", "timpani"],
  PERCUSSION: ["percusion", "percussio", "percussion"],
  VOICE: ["voz", "voces", "veu", "voice"],
  SOPRANO: ["soprano"],
  MEZZO_SOPRANO: ["mezzosoprano", "mezzo soprano", "mezzo"],
  CONTRALTO: ["contralto", "contralt"],
  TENOR: ["tenor", "tenores"],
  BARITONE: ["baritono", "bariton", "baritone"],
  BASS: ["bass"],
  SOLOISTS: ["solista", "soloist"],
  CHOIR: ["coro", "cor", "choir", "chorus"],
  ORCHESTRA: ["orquesta", "orquestra", "orchestra", "orquesta sinfonica", "orquestra simfonica"],
  STRING_ORCHESTRA: ["orquesta de cuerda", "orquestra de corda", "string orchestra"],
  CHAMBER_ORCHESTRA: ["orquesta de camara", "orquestra de cambra", "chamber orchestra"],
  CHAMBER_ENSEMBLE: ["conjunto de camara", "conjunt de cambra", "chamber ensemble"],
  STRING_QUARTET: ["cuarteto de cuerda", "quartet de corda", "string quartet"],
  STRINGS: ["cuerda", "corda", "string"],
  CONTINUO: ["continuo", "continu", "bajo continuo", "baix continu", "basso continuo"],
  WIND_BAND: ["banda", "banda de musica", "banda sinfonica", "wind band", "band", "wind ensemble"],
};

const FORM: Record<Form, string[]> = {
  SYMPHONY: ["sinfonia", "simfonia", "symphony"],
  SINFONIETTA: ["sinfonietta"],
  SYMPHONIE_CONCERTANTE: ["sinfonia concertante", "simfonia concertant", "symphonie concertante"],
  CONCERTO: ["concierto", "concert", "concerto"],
  CONCERTO_GROSSO: ["concerto grosso"],
  CONCERTINO: ["concertino"],
  SONATA: ["sonata"],
  SONATINA: ["sonatina"],
  TRIO_SONATA: ["sonata en trio", "trio sonata"],
  DUO: ["duo", "duet"],
  TRIO: ["trio"],
  QUARTET: ["cuarteto", "quartet"],
  QUINTET: ["quinteto", "quintet"],
  SEXTET: ["sexteto", "sextet"],
  SUITE: ["suite"],
  PARTITA: ["partita"],
  PRELUDE: ["preludio", "preludi", "prelude"],
  FUGUE: ["fuga", "fugue"],
  FANTASIA: ["fantasia", "fantasy"],
  TOCCATA: ["tocata", "toccata"],
  OVERTURE: ["obertura", "overture"],
  DIVERTIMENTO: ["divertimento"],
  SERENADE: ["serenata", "serenade"],
  NOCTURNE: ["nocturno", "nocturn", "nocturne", "notturno"],
  SCHERZO: ["scherzo"],
  WALTZ: ["vals", "valses", "valsos", "waltz"],
  MARCH: ["marcha", "marxa", "march"],
  RONDO: ["rondo"],
  MAZURKA: ["mazurca", "masurca", "mazurka"],
  MINUET: ["minueto", "minuet"],
  POLONAISE: ["polonesa", "polonaise"],
  DANCE: ["danza", "dansa", "dance"],
  ROMANCE: ["romanza", "romanca", "romance"],
  IMPROMPTU: ["impromptu"],
  BALLADE: ["balada", "ballade"],
  BARCAROLLE: ["barcarola", "barcarolle"],
  CHACONNE: ["chacona", "chaconne", "ciaccona"],
  ELEGY: ["elegia", "elegy"],
  BAGATELLE: ["bagatela", "bagatella", "bagatelle"],
  ETUDE: ["estudio", "estudi", "etude", "study"],
  VARIATIONS: ["variacion", "variacio", "variacions", "variation"],
  CAPRICCIO: ["capricho", "capriccio"],
  BERCEUSE: ["berceuse"],
  PASTORALE: ["pastoral", "pastorale"],
  PAVAN: ["pavana", "pavan"],
  GALLIARD: ["gallarda", "galliard"],
  MASS: ["misa", "missa", "mass"],
  REQUIEM: ["requiem"],
  CANTATA: ["cantata"],
  SONG: ["cancion", "canciones", "canco", "cancons", "song", "lied", "lieder"],
};

const EPOCH: Record<Epoch, string[]> = {
  MEDIEVAL: ["medieval", "edad media", "edat mitjana", "middle ages"],
  RENAISSANCE: ["renacimiento", "renacentista", "renaixement", "renaixentista", "renaissance"],
  BAROQUE: ["barroco", "barroca", "barroc", "barroques", "baroque"],
  CLASSICAL: ["clasicismo", "classicisme", "classicism"],
  EARLY_ROMANTIC: ["primer romanticismo", "primer romanticisme", "early romantic"],
  ROMANTIC: ["romanticismo", "romanticisme", "romantico", "romantica", "romantiques", "romantic"],
  LATE_ROMANTIC: [
    "romanticismo tardio",
    "romanticisme tarda",
    "late romantic",
    "posromanticismo",
    "postromanticismo",
    "postromanticisme",
  ],
  TWENTIETH_CENTURY: ["siglo xx", "segle xx", "twentieth century", "20th century"],
  POST_WAR: ["posguerra", "postguerra", "postwar", "post war"],
  TWENTY_FIRST_CENTURY: ["siglo xxi", "segle xxi", "twenty first century", "21st century"],
};

const GENRE: Partial<Record<Genre, string[]>> = {
  CHAMBER: ["musica de camara", "musica de cambra", "chamber music"],
  VOCAL: ["musica vocal", "vocal music"],
  ORCHESTRAL: ["musica orquestal", "musica orquestral", "orchestral music"],
  STAGE: ["opera", "ballet", "zarzuela", "sarsuela"],
};

/** Sin acentos ni mayúsculas y solo letras y números: «Romàntics» es «romantics». */
/** Palabras genéricas que no son un título: con alguna faceta, no se buscan. */
const GENERIC = new Set([
  "obra",
  "obras",
  "obres",
  "pieza",
  "piezas",
  "peca",
  "peces",
  "musica",
  "composicion",
  "composiciones",
  "composicio",
  "composicions",
  "work",
  "works",
  "piece",
  "pieces",
  "music",
  // En esta app todo es música clásica: «clásica» no es un título ni el clasicismo.
  "clasica",
  "clasicas",
  "clasico",
  "clasicos",
  "classica",
  "classiques",
  "classic",
  "classical",
]);

const normalize = (word: string) =>
  word
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** Cada palabra de una expresión, también en plural. */
const pluralForms = (word: string) => [
  word,
  `${word}s`,
  `${word}es`,
  // En catalán, las que acaban en -a hacen el plural en -es: simfonia, simfonies.
  ...(word.endsWith("a") ? [`${word.slice(0, -1)}es`] : []),
];

function variants(phrase: string): string[] {
  return phrase
    .split(" ")
    .reduce<string[]>(
      (prefixes, word) =>
        prefixes.flatMap((prefix) =>
          pluralForms(word).map((form) => (prefix ? `${prefix} ${form}` : form)),
        ),
      [""],
    );
}

const DICTIONARY = new Map<string, Facet>();
const add = <K extends Facet["kind"]>(kind: K, table: Partial<Record<string, string[]>>) => {
  for (const [value, phrases] of Object.entries(table)) {
    for (const phrase of phrases ?? []) {
      for (const variant of variants(phrase)) {
        if (!DICTIONARY.has(variant)) DICTIONARY.set(variant, { kind, value } as Facet);
      }
    }
  }
};
add("scoring", SCORING);
add("form", FORM);
add("epoch", EPOCH);
add("genre", GENRE);

const MAX_WORDS = Math.max(...[...DICTIONARY.keys()].map((key) => key.split(" ").length));

const sameFacet = (a: Facet, b: Facet) => a.kind === b.kind && a.value === b.value;

/**
 * Las facetas que hay en el texto, por orden y sin repetir, y el texto que queda sin ellas. Las
 * expresiones más largas van primero: «cuarteto de cuerda» antes que «cuarteto». Una faceta que la
 * persona ha quitado (`asText`) cuenta como texto.
 */
export function recognizeFacets(
  text: string,
  asText: readonly Facet[],
): { facets: Facet[]; text: string } {
  const words = text.split(/\s+/).filter(Boolean);
  const normalized = words.map(normalize);
  const facets: Facet[] = [];
  const rest: string[] = [];

  for (let i = 0; i < words.length;) {
    let matched = 0;
    for (
      let length = Math.min(MAX_WORDS, words.length - i);
      length > 0 && matched === 0;
      length--
    ) {
      const facet = DICTIONARY.get(normalized.slice(i, i + length).join(" "));
      if (facet === undefined || asText.some((skip) => sameFacet(skip, facet))) continue;
      if (!facets.some((known) => sameFacet(known, facet))) facets.push(facet);
      matched = length;
    }
    if (matched === 0) {
      rest.push(words[i]!);
      i++;
    } else {
      i += matched;
    }
  }
  const kept = facets.length === 0 ? rest : rest.filter((word) => !GENERIC.has(normalize(word)));
  return { facets, text: kept.join(" ") };
}
