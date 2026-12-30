import type { Genre, Scoring, ScoringGroup } from "@music/schemas";

const ORCHESTRAL = new Set<Scoring>([
  "ORCHESTRA",
  "STRING_ORCHESTRA",
  "CHAMBER_ORCHESTRA",
  "STRINGS",
]);
const VOICES = new Set<Scoring>([
  "VOICE",
  "SOPRANO",
  "MEZZO_SOPRANO",
  "CONTRALTO",
  "TENOR",
  "BARITONE",
  "BASS",
  "SOLOISTS",
  "CHOIR",
]);
/** Conjuntos pequeños que ya son «pocos instrumentos» por sí solos. */
const SMALL_ENSEMBLES = new Set<Scoring>(["STRING_QUARTET", "CHAMBER_ENSEMBLE"]);

/** Sin plantilla, el género de Open Opus (decidido con el autor el 2026-12-30). */
const BY_GENRE: Partial<Record<Genre, ScoringGroup>> = {
  VOCAL: "VOICES",
  ORCHESTRAL: "ORCHESTRA",
  CHAMBER: "FEW_INSTRUMENTS",
};

/**
 * Los grupos del cuestionario de F-12 (specs/facetas.md): orquesta, piano (solo el piano),
 * pocos instrumentos (de 2 a 9, sin orquesta, coro ni banda) y voces.
 */
export function scoringGroups(scoring: readonly Scoring[], genre: Genre | null): ScoringGroup[] {
  if (scoring.length === 0) {
    const group = genre === null ? undefined : BY_GENRE[genre];
    return group === undefined ? [] : [group];
  }
  const groups: ScoringGroup[] = [];
  const orchestral = scoring.some((value) => ORCHESTRAL.has(value));
  const voices = scoring.some((value) => VOICES.has(value));
  if (orchestral) groups.push("ORCHESTRA");
  if (voices) groups.push("VOICES");
  if (scoring.length === 1 && scoring[0] === "PIANO") groups.push("PIANO");
  const few =
    !orchestral &&
    !voices &&
    !scoring.includes("WIND_BAND") &&
    (scoring.length >= 2 || scoring.some((value) => SMALL_ENSEMBLES.has(value)));
  if (few) groups.push("FEW_INSTRUMENTS");
  return groups;
}
