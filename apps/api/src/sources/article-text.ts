/**
 * Limpia el texto plano de un artículo de Wikipedia (TextExtracts con `exsectionformat=wiki`) y lo
 * separa en secciones y párrafos (specs/rag.md, «Fragmentos»). Las tablas ya no llegan: TextExtracts
 * las quita.
 */

export interface ArticleSection {
  /** «Historia > Estreno». La introducción va sin título. */
  section: string;
  paragraphs: string[];
}

/**
 * Secciones que no se usan, con todas sus subsecciones: referencias, notas, bibliografía, enlaces
 * externos, «véase también» y discografías, en los cuatro idiomas de las fuentes.
 */
const EXCLUDED = new Set(
  [
    // en
    "references",
    "notes",
    "footnotes",
    "citations",
    "sources",
    "bibliography",
    "further reading",
    "external links",
    "see also",
    "discography",
    "recordings",
    "selected recordings",
    // es
    "referencias",
    "notas",
    "fuentes",
    "bibliografía",
    "enlaces externos",
    "véase también",
    "discografía",
    "grabaciones",
    // ca
    "referències",
    "fonts",
    "bibliografia",
    "enllaços externs",
    "vegeu també",
    "discografia",
    "enregistraments",
    // de
    "einzelnachweise",
    "anmerkungen",
    "quellen",
    "literatur",
    "weblinks",
    "siehe auch",
    "diskografie",
    "diskographie",
    "einspielungen",
    "aufnahmen",
    "tonträger",
  ].map((title) => title.normalize("NFC")),
);

const HEADING = /^(={2,6})\s*(.*?)\s*\1$/;
/** Marcas de cita que a veces deja TextExtracts: [1], [a], [nota 1], [cita requerida]… */
const CITATION_MARK =
  /\[(?:\d{1,3}|[a-z]|nota \d{1,3}|note \d{1,3}|cita requerida|citation needed|cal citació|zitat benötigt|Zitat benötigt)\]/gi;
const TAG = /<\/?[a-z][^<>]*>/gi;

function clean(text: string): string {
  return text.replace(TAG, "").replace(CITATION_MARK, "").replace(/\s+/g, " ").trim();
}

export function articleSections(extract: string): ArticleSection[] {
  const sections: ArticleSection[] = [];
  /** Los títulos abiertos, por nivel: el 2 es el primero. */
  const path: string[] = [];
  /** Nivel de la sección excluida en la que estamos, o null. */
  let excludedLevel: number | null = null;
  let current: ArticleSection = { section: "", paragraphs: [] };
  let lines: string[] = [];

  const closeParagraph = () => {
    const paragraph = clean(lines.join(" "));
    if (paragraph !== "" && excludedLevel === null) current.paragraphs.push(paragraph);
    lines = [];
  };
  const closeSection = () => {
    closeParagraph();
    if (current.paragraphs.length > 0) sections.push(current);
  };

  for (const line of extract.split("\n")) {
    const heading = HEADING.exec(line.trim());
    if (heading) {
      closeSection();
      const level = heading[1]!.length;
      const title = clean(heading[2]!);
      path.length = Math.max(0, level - 2);
      path[level - 2] = title;
      if (excludedLevel !== null && level <= excludedLevel) excludedLevel = null;
      if (excludedLevel === null && EXCLUDED.has(title.toLowerCase().normalize("NFC"))) {
        excludedLevel = level;
      }
      current = { section: path.filter((part) => part !== undefined).join(" > "), paragraphs: [] };
      continue;
    }
    if (line.trim() === "") closeParagraph();
    else lines.push(line);
  }
  closeSection();
  return sections;
}
