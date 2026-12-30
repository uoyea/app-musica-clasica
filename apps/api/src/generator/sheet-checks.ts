import type {
  AboutSection,
  AiFact,
  Claim,
  FactKind,
  FormSection,
  Paragraph,
  SheetDraft,
  SheetTranslation,
} from "@music/schemas";

/**
 * Las comprobaciones del servidor, sin IA (F-03 y F-22). El servidor no se fía de lo que recibe:
 * cada afirmación cita fragmentos de la obra o de su compositor, y sus cifras escritas con dígitos
 * están en esos fragmentos o en los datos verificados. Una cifra no se apoya solo en un libro.
 * Las cifras escritas con letras las vigila el repaso del PC (acordado con el autor el 2026-12-30).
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
}

export interface CheckedSheet {
  about: AboutSection | null;
  form: FormSection | null;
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

function filterAbout(section: AboutSection | null, keep: Keep): AboutSection | null {
  if (section === null) return null;
  const paragraphs = filterParagraphs(section.paragraphs, "about.p", keep);
  if (paragraphs.length === 0) return null;
  return { paragraphs, deeper: filterParagraphs(section.deeper, "about.d", keep) };
}

/** Sin el párrafo general, la sección no se sostiene y no se publica. */
function filterForm(section: FormSection | null, keep: Keep): FormSection | null {
  if (section === null) return null;
  const general = filterParagraph(section.general, "form.g", keep);
  if (general === null) return null;
  return {
    general,
    movements: section.movements.flatMap((movement, index) => {
      const paragraph = filterParagraph(movement.paragraph, `form.m.${index}`, keep);
      return paragraph === null ? [] : [{ title: movement.title, paragraph }];
    }),
    deeper: filterParagraphs(section.deeper, "form.d", keep),
  };
}

function claimsOf(sheet: {
  about: AboutSection | null;
  form: FormSection | null;
}): Map<string, Claim> {
  const claims = new Map<string, Claim>();
  const add = (prefix: string, paragraph: Paragraph) =>
    paragraph.claims.forEach((claim, index) => claims.set(`${prefix}.${index}`, claim));
  sheet.about?.paragraphs.forEach((paragraph, p) => add(`about.p.${p}`, paragraph));
  sheet.about?.deeper.forEach((paragraph, p) => add(`about.d.${p}`, paragraph));
  if (sheet.form) add("form.g", sheet.form.general);
  sheet.form?.movements.forEach((movement, m) => add(`form.m.${m}`, movement.paragraph));
  sheet.form?.deeper.forEach((paragraph, p) => add(`form.d.${p}`, paragraph));
  return claims;
}

/** Los fragmentos que citan las afirmaciones de una o varias secciones. */
export function citedFragments(sheet: {
  about: AboutSection | null;
  form: FormSection | null;
}): Set<string> {
  return new Set([...claimsOf(sheet).values()].flatMap((claim) => claim.fragmentIds));
}

const sameNumbers = (a: string, b: string) =>
  [...numbersIn(a)].sort().join(",") === [...numbersIn(b)].sort().join(",");

/**
 * La traducción vale si tiene las mismas secciones y afirmaciones, con las mismas citas y las
 * mismas cifras, y los mismos datos. Si no, se descarta entera (F-22).
 */
export function translationMatches(draft: SheetDraft, translation: SheetTranslation): boolean {
  if ((draft.about === null) !== (translation.about === null)) return false;
  if ((draft.form === null) !== (translation.form === null)) return false;
  if (draft.form !== null && translation.form !== null) {
    if (draft.form.movements.length !== translation.form.movements.length) return false;
  }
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
  const keep: Keep = (key, claim) => {
    const backed = claimIsBacked(claim, context);
    verdicts.set(key, backed);
    return backed;
  };
  const about = filterAbout(draft.about, keep);
  const form = filterForm(draft.form, keep);
  const kinds = new Set<FactKind>();
  const factVerdicts = draft.facts.map((fact) => {
    const backed = factIsBacked(fact, context) && !kinds.has(fact.kind);
    if (backed) kinds.add(fact.kind);
    return backed;
  });
  const facts = draft.facts.filter((_, index) => factVerdicts[index]);

  // Lo que el filtro no llegó a mirar (un párrafo general vacío quita su sección entera) cuenta
  // también como descartado.
  const kept = claimsOf({ about, form });
  const total = claimsOf(draft).size;

  let checkedTranslation: SheetTranslation | null = null;
  if (translation !== null && translationMatches(draft, translation)) {
    const sameAsSpanish: Keep = (key) => verdicts.get(key) === true;
    const translatedAbout = filterAbout(translation.about, sameAsSpanish);
    const translatedForm = filterForm(translation.form, sameAsSpanish);
    if (
      (translatedAbout === null) === (about === null) &&
      (translatedForm === null) === (form === null)
    ) {
      checkedTranslation = {
        about: translatedAbout,
        form: translatedForm,
        facts: translation.facts.filter((_, index) => factVerdicts[index]),
      };
    }
  }

  const fragmentIds = citedFragments({ about, form });
  for (const fact of facts) fragmentIds.add(fact.fragmentId);
  return {
    about,
    form,
    facts,
    fragmentIds,
    discardedClaims: total - kept.size,
    discardedFacts: draft.facts.length - facts.length,
    translation: checkedTranslation,
  };
}
