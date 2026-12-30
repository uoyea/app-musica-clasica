import type {
  AboutSection,
  AiFact,
  Claim,
  FactKind,
  FormAnalysisSection,
  FormOverviewSection,
  Paragraph,
  SheetDraft,
  SheetTranslation,
} from "@music/schemas";
import { isCopied, isEmptyFactValue } from "@music/schemas";

/**
 * Las comprobaciones del servidor, sin IA (F-03 y F-22). El servidor no se fía de lo que recibe:
 * cada afirmación cita fragmentos de la obra o de su compositor, y sus cifras escritas con dígitos
 * están en esos fragmentos o en los datos verificados. Una cifra no se apoya solo en un libro.
 * Las cifras escritas con letras las vigila el repaso del PC (acordado con el autor el 2026-12-30).
 * Tampoco copia su fragmento: 8 palabras seguidas iguales no valen (specs/fichas-extensas.md).
 */

export interface CheckFragment {
  text: string;
  type: "WIKIPEDIA" | "TEXTBOOK" | "BOOK";
}

export interface CheckContext {
  /** Los fragmentos de la obra y de su compositor, por id. */
  fragments: ReadonlyMap<string, CheckFragment>;
  /** Las cifras de los datos verificados: títulos, años del compositor y datos básicos. */
  verifiedNumbers: ReadonlySet<string>;
  /** Los datos básicos que ya tiene de una fuente verificada: la IA no los sustituye. */
  verifiedKinds: ReadonlySet<FactKind>;
  /** Los títulos de la obra y de sus movimientos: repetirlos no es copiar. */
  titles: readonly string[];
}

/** Las tres secciones de texto de la ficha, en un idioma. */
export interface SheetSections {
  about: AboutSection | null;
  overview: FormOverviewSection | null;
  analysis: FormAnalysisSection | null;
}

export interface CheckedSheet extends SheetSections {
  facts: AiFact[];
  /** Los fragmentos que citan las afirmaciones que quedan. */
  fragmentIds: Set<string>;
  discardedClaims: number;
  discardedFacts: number;
  /** La traducción con lo mismo que se ha quitado del castellano, o null si no vale. */
  translation: SheetTranslation | null;
}

/** Los números escritos con dígitos, sin ceros a la izquierda: «1808», «67», «5». */
export function numbersIn(text: string): string[] {
  return (text.match(/\d+/g) ?? []).map((digits) => digits.replace(/^0+(?=\d)/, ""));
}

const normalize = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

export function claimIsBacked(claim: Claim, context: CheckContext): boolean {
  const cited = claim.fragmentIds.map((id) => context.fragments.get(id));
  if (cited.some((fragment) => fragment === undefined)) return false;
  if (cited.some((fragment) => isCopied(claim.text, fragment!.text, context.titles))) return false;
  const backing = new Set<string>(context.verifiedNumbers);
  for (const fragment of cited) {
    if (fragment!.type !== "BOOK")
      for (const number of numbersIn(fragment!.text)) backing.add(number);
  }
  return numbersIn(claim.text).every((number) => backing.has(number));
}

export function factIsBacked(fact: AiFact, context: CheckContext): boolean {
  const fragment = context.fragments.get(fact.fragmentId);
  if (fragment === undefined || fragment.type !== "WIKIPEDIA") return false;
  if (context.verifiedKinds.has(fact.kind)) return false;
  // «No disponible» no es un dato, aunque traiga una cita real.
  if (isEmptyFactValue(fact.value)) return false;
  if (!normalize(fragment.text).includes(normalize(fact.quote))) return false;
  const quoted = new Set(numbersIn(fact.quote));
  return numbersIn(fact.value).every((number) => quoted.has(number));
}

/** Recorre las afirmaciones de una ficha con una clave estable para cada una. */
type Keep = (key: string, claim: Claim) => boolean;

function filterParagraph(paragraph: Paragraph, prefix: string, keep: Keep): Paragraph | null {
  const claims = paragraph.claims.filter((claim, index) => keep(`${prefix}.${index}`, claim));
  return claims.length === 0 ? null : { claims };
}

function filterParagraphs(paragraphs: Paragraph[], prefix: string, keep: Keep): Paragraph[] {
  return paragraphs.flatMap(
    (paragraph, index) => filterParagraph(paragraph, `${prefix}.${index}`, keep) ?? [],
  );
}

/**
 * Quita las afirmaciones que no pasan. Una parte se queda fuera si pierde lo principal: un apartado
 * de «La obra» sus párrafos, «La obra» todos sus apartados, «Cómo es» sus párrafos y «Forma y
 * análisis» todos sus movimientos.
 */
function filterSections(sheet: SheetSections, keep: Keep): SheetSections {
  const parts = (sheet.about?.parts ?? []).flatMap((part) => {
    const paragraphs = filterParagraphs(part.paragraphs, `about.${part.part}.p`, keep);
    const deeper = filterParagraphs(part.deeper, `about.${part.part}.d`, keep);
    return paragraphs.length === 0 ? [] : [{ part: part.part, paragraphs, deeper }];
  });
  const overview = sheet.overview && {
    paragraphs: filterParagraphs(sheet.overview.paragraphs, "overview.p", keep),
    deeper: filterParagraphs(sheet.overview.deeper, "overview.d", keep),
  };
  const analysis = sheet.analysis && {
    movements: sheet.analysis.movements.flatMap((movement, index) => {
      const paragraph = filterParagraph(movement.paragraph, `analysis.m.${index}`, keep);
      return paragraph === null ? [] : [{ title: movement.title, paragraph }];
    }),
    deeper: filterParagraphs(sheet.analysis.deeper, "analysis.d", keep),
  };
  return {
    about: parts.length > 0 ? { parts } : null,
    overview: overview && overview.paragraphs.length > 0 ? overview : null,
    analysis: analysis && analysis.movements.length > 0 ? analysis : null,
  };
}

function claimsOf(sheet: SheetSections): Map<string, Claim> {
  const claims = new Map<string, Claim>();
  filterSections(sheet, (key, claim) => {
    claims.set(key, claim);
    return true;
  });
  return claims;
}

/** Los fragmentos que citan las afirmaciones de una o varias secciones. */
export function citedFragments(sheet: Partial<SheetSections>): Set<string> {
  const claims = claimsOf({
    about: sheet.about ?? null,
    overview: sheet.overview ?? null,
    analysis: sheet.analysis ?? null,
  });
  return new Set([...claims.values()].flatMap((claim) => claim.fragmentIds));
}

const sameNumbers = (a: string, b: string) =>
  [...numbersIn(a)].sort().join(",") === [...numbersIn(b)].sort().join(",");

const presence = (sheet: SheetSections) =>
  [sheet.about, sheet.overview, sheet.analysis].map((section) => section === null).join();

/**
 * La traducción vale si tiene las mismas secciones y afirmaciones, con las mismas citas y las
 * mismas cifras, y los mismos datos. Si no, se descarta entera (F-22).
 */
export function translationMatches(draft: SheetDraft, translation: SheetTranslation): boolean {
  if (presence(draft) !== presence(translation)) return false;
  if (draft.analysis?.movements.length !== translation.analysis?.movements.length) return false;
  const original = claimsOf(draft);
  const translated = claimsOf(translation);
  if (original.size !== translated.size) return false;
  for (const [key, claim] of original) {
    const other = translated.get(key);
    if (other === undefined) return false;
    if (other.fragmentIds.join(",") !== claim.fragmentIds.join(",")) return false;
    if (!sameNumbers(claim.text, other.text)) return false;
  }
  if (draft.facts.length !== translation.facts.length) return false;
  return draft.facts.every(
    (fact, index) =>
      translation.facts[index]!.kind === fact.kind &&
      sameNumbers(fact.value, translation.facts[index]!.value),
  );
}

/** Aplica las comprobaciones y quita lo que no pasa, en castellano y en la traducción. */
export function checkSheet(
  draft: SheetDraft,
  translation: SheetTranslation | null,
  context: CheckContext,
): CheckedSheet {
  const verdicts = new Map<string, boolean>();
  const sections = filterSections(draft, (key, claim) => {
    const backed = claimIsBacked(claim, context);
    verdicts.set(key, backed);
    return backed;
  });
  const kinds = new Set<FactKind>();
  const factVerdicts = draft.facts.map((fact) => {
    const backed = factIsBacked(fact, context) && !kinds.has(fact.kind);
    if (backed) kinds.add(fact.kind);
    return backed;
  });
  const facts = draft.facts.filter((_, index) => factVerdicts[index]);

  // Lo que se queda fuera con su sección (una «Cómo es» vacía, por ejemplo) cuenta también como
  // descartado.
  const kept = claimsOf(sections);
  const total = claimsOf(draft).size;

  let checkedTranslation: SheetTranslation | null = null;
  if (translation !== null && translationMatches(draft, translation)) {
    const translated = filterSections(translation, (key) => verdicts.get(key) === true);
    if (presence(translated) === presence(sections)) {
      checkedTranslation = {
        ...translated,
        facts: translation.facts.filter((_, index) => factVerdicts[index]),
      };
    }
  }

  const fragmentIds = citedFragments(sections);
  for (const fact of facts) fragmentIds.add(fact.fragmentId);
  return {
    ...sections,
    facts,
    fragmentIds,
    discardedClaims: total - kept.size,
    discardedFacts: draft.facts.length - facts.length,
    translation: checkedTranslation,
  };
}
