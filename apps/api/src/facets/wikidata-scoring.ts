import type { Scoring } from "@music/schemas";

/**
 * La instrumentación de Wikidata (P870) traducida a la lista cerrada (specs/facetas.md). Los
 * valores son los que tenían las obras enlazadas del catálogo el 2026-12-30, comprobados uno a uno
 * con su nombre en Wikidata. Lo que no encaja en la lista (mandolina, tuba, sintetizador…) no entra.
 */
const WIKIDATA_SCORING: Record<string, readonly Scoring[]> = {
  // Teclados
  Q5994: ["PIANO"], // piano
  Q227484: ["PIANO"], // piano four hands
  Q1521313: ["PIANO"], // fortepiano
  Q81982: ["HARPSICHORD"], // harpsichord
  Q1444: ["ORGAN"], // organ
  Q281460: ["ORGAN"], // pipe organ
  Q15976349: ["ORGAN"], // church organ
  Q1930186: ["ORGAN"], // positive organ
  Q52954: ["KEYBOARD"], // keyboard instrument
  Q12460259: ["HARMONIUM"], // reed organ
  // Cuerda
  Q8355: ["VIOLIN"], // violin
  Q80284: ["VIOLA"], // viola
  Q8371: ["CELLO"], // cello
  Q80019: ["DOUBLE_BASS"], // double bass
  Q51446928: ["VIOLA_DA_GAMBA"], // bass viol
  Q40125: ["VIOLA_DA_GAMBA"], // viol
  Q6607: ["GUITAR"], // guitar
  Q719120: ["GUITAR"], // classical guitar
  Q180733: ["LUTE"], // lute
  Q840920: ["LUTE"], // theorbo
  Q47369: ["HARP"], // harp
  // Viento y percusión
  Q11405: ["FLUTE"], // flute
  Q209554: ["FLUTE"], // Western concert flute
  Q16875637: ["FLUTE"], // transverse flute
  Q2626629: ["FLUTE"], // Baroque flute
  Q187851: ["RECORDER"], // recorder
  Q8377: ["OBOE"], // oboe
  Q8343: ["CLARINET"], // clarinet
  Q7563204: ["CLARINET"], // soprano clarinet
  Q277815: ["CLARINET"], // A clarinet
  Q8345: ["CLARINET"], // bass clarinet
  Q159998: ["BASSOON"], // bassoon
  Q163759: ["HORN"], // horn
  Q1757829: ["HORN"], // natural horn
  Q8338: ["TRUMPET"], // trumpet
  Q8350: ["TROMBONE"], // trombone
  Q10426885: ["TROMBONE"], // bass trombone
  Q2290259: ["TROMBONE"], // tenor trombone
  Q46996061: ["TROMBONE"], // contrabass trombone
  Q189737: ["TIMPANI"], // timpani
  Q133163: ["PERCUSSION"], // percussion instrument
  Q7167188: ["PERCUSSION"], // percussion ensemble
  Q211028: ["PERCUSSION"], // kick drum
  Q208421: ["PERCUSSION"], // snare drum
  Q190172: ["PERCUSSION"], // cymbal
  Q201735: ["PERCUSSION"], // triangle
  Q3216262: ["PERCUSSION"], // tam-tam
  Q208320: ["PERCUSSION"], // gong
  Q626035: ["PERCUSSION"], // glockenspiel
  Q165666: ["PERCUSSION"], // xylophone
  Q178812: ["PERCUSSION"], // tubular bell
  Q957212: ["PERCUSSION"], // wood block
  // Voces
  Q17172850: ["VOICE"], // voice
  Q7390: ["VOICE"], // human voice
  Q30903: ["SOPRANO"], // soprano
  Q58192: ["SOPRANO"], // coloratura soprano
  Q186506: ["MEZZO_SOPRANO"], // mezzo-soprano
  Q37137: ["CONTRALTO"], // contralto
  Q6983813: ["CONTRALTO"], // alto
  Q27914: ["TENOR"], // tenor
  Q31687: ["BARITONE"], // baritone
  Q27911: ["BASS"], // bass
  // Conjuntos
  Q131186: ["CHOIR"], // choir
  Q2972150: ["CHOIR"], // choir
  Q3276909: ["CHOIR"], // mixed choir
  Q1684352: ["CHOIR"], // male choir
  Q1451652: ["CHOIR"], // female choir
  Q1948826: ["CHOIR"], // SATB choir
  Q42998: ["ORCHESTRA"], // orchestra
  Q239582: ["ORCHESTRA"], // symphony orchestra
  Q19189865: ["ORCHESTRA"], // stage orchestra
  Q1090674: ["STRING_ORCHESTRA"], // string orchestra
  Q2470540: ["CHAMBER_ORCHESTRA"], // chamber orchestra
  Q207338: ["STRING_QUARTET"], // string quartet
  Q2997126: ["STRINGS"], // string section
  Q114237252: ["CONTINUO"], // continuo group
  Q724321: ["CONTINUO"], // thoroughbass
  Q881942: ["WIND_BAND"], // wind orchestra
  Q11288436: ["WIND_BAND"], // wind ensemble
  Q43304311: ["PIANO", "VIOLIN", "CELLO"], // piano trio
  Q29787068: ["VIOLIN", "VIOLA", "CELLO"], // string trio
  Q625337: ["FLUTE", "VIOLIN", "VIOLA", "CELLO"], // flute quartet
  Q1744452: ["CLARINET", "STRING_QUARTET"], // Clarinet quintet
};

/** La plantilla de una obra según su instrumentación en Wikidata, sin repetir. */
export function scoringFromWikidata(ids: readonly string[]): Scoring[] {
  return [...new Set(ids.flatMap((id) => WIKIDATA_SCORING[id] ?? []))];
}
