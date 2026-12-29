/**
 * Qué fragmentos se entregan para un tema (specs/rag.md, «Búsqueda de fragmentos»), a partir de los
 * 24 más cercanos ya ordenados.
 */

export type SourceKind = "WIKIPEDIA" | "TEXTBOOK" | "BOOK";
export type FragmentOwner = "WORK" | "COMPOSER";

export interface RankedFragment {
  id: string;
  owner: FragmentOwner;
  type: SourceKind;
}

/** Los candidatos que se miran. */
export const CANDIDATES = 24;
/** Como mucho, del compositor, si la obra tiene textos propios. */
export const MAX_COMPOSER = 3;
/** Puestos reservados a fuentes que no son Wikipedia, si están entre los candidatos. */
export const RESERVED_OTHER = 4;

export function selectFragments<T extends RankedFragment>(
  ranked: readonly T[],
  options: { limit: number; workHasOwnTexts: boolean },
): T[] {
  const candidates = ranked.slice(0, CANDIDATES);
  const maxComposer = options.workHasOwnTexts ? MAX_COMPOSER : Infinity;
  const chosen = new Set<number>();
  let composer = 0;

  const take = (index: number): boolean => {
    if (chosen.size >= options.limit || chosen.has(index)) return false;
    const fragment = candidates[index]!;
    if (fragment.owner === "COMPOSER") {
      if (composer >= maxComposer) return false;
      composer++;
    }
    chosen.add(index);
    return true;
  };

  let reserved = 0;
  for (let i = 0; i < candidates.length && reserved < RESERVED_OTHER; i++) {
    if (candidates[i]!.type !== "WIKIPEDIA" && take(i)) reserved++;
  }
  for (let i = 0; i < candidates.length; i++) take(i);

  return [...chosen].sort((a, b) => a - b).map((index) => candidates[index]!);
}
