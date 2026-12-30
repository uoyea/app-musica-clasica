import { type DefaultTreeAdapterTypes as T, parse } from "parse5";

/**
 * De HTML a texto plano (specs/rag-parte-2.md, «Descarga»): un párrafo por bloque, separados por
 * una línea en blanco, y los títulos como en Wikipedia (`== Título ==`), para partirlos igual.
 * Solo lo usa `pnpm sources:fetch`: la API nunca lee HTML de estas fuentes.
 */

type Node = T.ChildNode | T.Document;

const isElement = (node: Node): node is T.Element => "tagName" in node;
const attr = (element: T.Element, name: string) =>
  element.attrs.find((a) => a.name === name)?.value ?? "";
const classes = (element: T.Element) => attr(element, "class").split(/\s+/);
const children = (node: Node): T.ChildNode[] => ("childNodes" in node ? node.childNodes : []);

/** El primer elemento, en orden del documento, que cumple la condición. */
function find(node: Node, test: (element: T.Element) => boolean): T.Element | null {
  for (const child of children(node)) {
    if (isElement(child) && test(child)) return child;
    const found = find(child, test);
    if (found !== null) return found;
  }
  return null;
}

/** El texto de un elemento sin lo que se quita, con los espacios normalizados. */
function textOf(node: Node, skip: (element: T.Element) => boolean): string {
  const parts: string[] = [];
  const walk = (current: Node) => {
    for (const child of children(current)) {
      if (child.nodeName === "#text") parts.push((child as T.TextNode).value);
      else if (isElement(child)) {
        if (child.tagName === "br") parts.push(" ");
        else if (!skip(child)) walk(child);
      }
    }
  };
  walk(node);
  return parts.join("").replace(/\s+/g, " ").trim();
}

const HEADINGS: Record<string, string> = {
  h1: "==",
  h2: "==",
  h3: "===",
  h4: "====",
  h5: "====",
  h6: "====",
};

const heading = (tag: string, text: string) => `${HEADINGS[tag]} ${text} ${HEADINGS[tag]}`;

/** Un párrafo que no tiene ninguna letra (por ejemplo, el punto que queda al quitar un enlace). */
const hasLetters = (text: string) => /\p{L}/u.test(text);

// ---------------------------------------------------------------------------------------------
// Project Gutenberg

const GUTENBERG_START = "pg-start-separator";
const GUTENBERG_END = "pg-end-separator";

/** Lo que no es del texto del libro: números de página, notas, imágenes, tablas y citas en bloque. */
function gutenbergSkip(element: T.Element): boolean {
  const names = classes(element);
  return (
    ["img", "table", "blockquote", "figure", "script", "style"].includes(element.tagName) ||
    names.includes("pagenum") ||
    names.includes("fnanchor") ||
    names.includes("footnote") ||
    names.includes("footnotes") ||
    names.includes("caption") ||
    names.some((name) => name.startsWith("fig"))
  );
}

/** Un libro de Project Gutenberg: solo lo que hay entre sus marcas de inicio y fin. */
export function gutenbergText(html: string): string {
  const document = parse(html);
  const start = find(document, (e) => attr(e, "id") === GUTENBERG_START);
  const end = find(document, (e) => attr(e, "id") === GUTENBERG_END);
  if (
    start === null ||
    end === null ||
    !textOf(start, () => false).startsWith("*** START OF") ||
    !textOf(end, () => false).startsWith("*** END OF")
  ) {
    throw new Error("Faltan las marcas de inicio y fin de Project Gutenberg");
  }

  const blocks: string[] = [];
  let state: "before" | "inside" | "after" = "before";
  const walk = (node: Node) => {
    for (const child of children(node)) {
      if (state === "after") return;
      if (!isElement(child)) continue;
      if (child === start) {
        state = "inside";
        continue;
      }
      if (child === end) {
        state = "after";
        return;
      }
      if (state === "inside") {
        if (gutenbergSkip(child)) continue;
        if (child.tagName in HEADINGS || child.tagName === "p") {
          const text = textOf(child, gutenbergSkip);
          if (hasLetters(text)) {
            blocks.push(child.tagName === "p" ? text : heading(child.tagName, text));
          }
          continue;
        }
      }
      walk(child);
    }
  };
  walk(document);
  return blocks.join("\n\n");
}

// ---------------------------------------------------------------------------------------------
// LibreTexts

const CONTENT = "mt-content-container";
/** Las fórmulas con las que LibreTexts numera figuras y tablas: «\(\PageIndex{1}\)». */
const PAGE_INDEX = /\\\(\\PageIndex\{\d+\}\\\)/g;
const URL_TEXT = /\b(?:https?:\/\/|www\.)\S+/gi;
/** Lo que queda de una dirección partida en dos líneas: «ni/deh-vieni-alla-finestra/». */
const URL_REST = /\S*\/\S*\/\S*/g;
/** Los minutos de las guías de escucha (specs/rag.md): «(starting at 12:17)» o «10:35». */
const MINUTES_ASIDE = /\s*\([^()]*\b\d{1,2}:\d{2}\b[^()]*\)/g;
const MINUTES = /\b\d{1,2}:\d{2}(?::\d{2})?\b/g;
/** El aviso de que los minutos siguen una grabación concreta. */
const TIME_INDEX = /^Time index\b/i;
/** Una tabla en la que ninguna celda tiene 4 palabras es un esquema, no texto. */
const MIN_TABLE_WORDS = 4;

/** Lo que no es texto de los autores: imágenes, notas, scripts y la atribución de la página. */
function libretextsSkip(element: T.Element): boolean {
  return (
    ["figure", "img", "sup", "script", "style", "audio", "video", "iframe"].includes(
      element.tagName,
    ) || classes(element).includes("autoattribution")
  );
}

function libretextsParagraph(node: Node): string | null {
  const text = textOf(node, libretextsSkip)
    .replace(PAGE_INDEX, "")
    .replace(URL_TEXT, "")
    .replace(URL_REST, "")
    .replace(MINUTES_ASIDE, "")
    .replace(MINUTES, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
  if (!hasLetters(text) || /^footnote:/i.test(text) || TIME_INDEX.test(text)) return null;
  return text;
}

const rowsOf = (table: T.Element): T.Element[] => {
  const rows: T.Element[] = [];
  const walk = (node: Node) => {
    for (const child of children(node)) {
      if (!isElement(child)) continue;
      if (child.tagName === "tr") rows.push(child);
      else if (child.tagName !== "table") walk(child);
    }
  };
  walk(table);
  return rows;
};
const cellsOf = (row: T.Element) =>
  children(row).filter((c): c is T.Element => isElement(c) && ["td", "th"].includes(c.tagName));

const span = (cell: T.Element, name: string) =>
  Math.max(1, Math.min(50, Number.parseInt(attr(cell, name), 10) || 1));

/** La tabla como cuadrícula: una celda que ocupa varias filas o columnas aparece en todas. */
function gridOf(rows: readonly T.Element[]): T.Element[][] {
  const grid: T.Element[][] = rows.map(() => []);
  rows.forEach((row, r) => {
    let column = 0;
    for (const cell of cellsOf(row)) {
      while (grid[r]![column] !== undefined) column++;
      for (let dr = 0; dr < span(cell, "rowspan") && r + dr < rows.length; dr++) {
        for (let dc = 0; dc < span(cell, "colspan"); dc++) grid[r + dr]![column + dc] = cell;
      }
      column += span(cell, "colspan");
    }
  });
  return grid;
}

/** Los párrafos y elementos de lista de una celda, a cualquier nivel, o la celda entera si no tiene. */
function cellParagraphs(cell: T.Element): string[] {
  const sources: T.Element[] = [];
  const walk = (node: Node) => {
    for (const child of children(node)) {
      if (!isElement(child) || libretextsSkip(child)) continue;
      if (child.tagName === "p" || child.tagName === "li") sources.push(child);
      else walk(child);
    }
  };
  walk(cell);
  return (sources.length > 0 ? sources : [cell]).flatMap(
    (source) => libretextsParagraph(source) ?? [],
  );
}

/** El recuadro de audio de una guía de escucha: la dirección y los intérpretes. */
const isAudioBox = (cell: T.Element) => {
  const text = textOf(cell, libretextsSkip);
  return /Listening Guide/i.test(text) && /For audio/i.test(text);
};
const isTime = (cell: T.Element | undefined) =>
  cell !== undefined && /^\d{1,2}:\d{2}/.test(textOf(cell, libretextsSkip));

/** La columna que describe la música, que sigue en las tablas de minutos siguientes. */
interface TableState {
  descriptionColumn: number | null;
}

/**
 * Las tablas del manual: el recuadro de audio no entra; los esquemas, tampoco; de las tablas de
 * minutos, que a veces siguen en otra tabla sin cabecera, solo entra la columna que describe la
 * música; de las demás (los datos de la obra), cada párrafo.
 */
function libretextsTable(table: T.Element, state: TableState): string[] {
  const text = textOf(table, libretextsSkip);
  if (/^Table\s*\\\(\\PageIndex/.test(text)) return [];

  const rows = rowsOf(table);
  const grid = gridOf(rows);
  const isTiming = (cell: T.Element | undefined) =>
    cell !== undefined && /^Timing$/i.test(textOf(cell, libretextsSkip));
  const header = grid.findIndex((row) => row.some(isTiming));
  const unique = (cells: readonly (T.Element | undefined)[]) =>
    [...new Set(cells)].filter((cell): cell is T.Element => cell !== undefined);
  const describe = (cells: readonly (T.Element | undefined)[]) =>
    unique(cells)
      .filter((cell) => !isAudioBox(cell))
      .flatMap(cellParagraphs);

  if (header !== -1) {
    // Lo de antes de la cabecera (el movimiento) entra; de lo de después, solo la descripción.
    const column = grid[header]!.findIndex(
      (cell) => cell !== undefined && /^Performing Forces/i.test(textOf(cell, libretextsSkip)),
    );
    state.descriptionColumn = column === -1 ? null : column;
    const before = describe(grid.slice(0, header).flat());
    if (column === -1) return before;
    return [...before, ...describe(grid.slice(header + 1).map((row) => row[column]))];
  }

  // La continuación de una tabla de minutos: filas que empiezan por un minuto.
  if (state.descriptionColumn !== null && grid.length > 0 && grid.every((row) => isTime(row[0]))) {
    const column = state.descriptionColumn;
    return describe(grid.map((row) => row[column]));
  }
  state.descriptionColumn = null;

  const cells = unique(grid.flat());
  const words = (cell: T.Element) => textOf(cell, libretextsSkip).split(/\s+/).length;
  if (!cells.some((cell) => words(cell) >= MIN_TABLE_WORDS)) return [];
  return describe(cells);
}

/** Una sección del manual en LibreTexts: solo el texto de sus autores. */
export function libretextsText(html: string): string {
  const container = find(parse(html), (e) => classes(e).includes(CONTENT));
  if (container === null) throw new Error("No está el contenido de la página de LibreTexts");

  const blocks: string[] = [];
  const state: TableState = { descriptionColumn: null };
  const walk = (node: Node) => {
    for (const child of children(node)) {
      if (!isElement(child) || libretextsSkip(child)) continue;
      if (child.tagName === "table") blocks.push(...libretextsTable(child, state));
      else if (child.tagName in HEADINGS) {
        const text = libretextsParagraph(child);
        if (text !== null) blocks.push(heading(child.tagName, text));
      } else if (child.tagName === "p" || child.tagName === "li") {
        const text = libretextsParagraph(child);
        if (text !== null) blocks.push(text);
      } else walk(child);
    }
  };
  walk(container);
  return blocks.join("\n\n");
}

// ---------------------------------------------------------------------------------------------
// Wikisource (el Grove de 1900)

/** El texto de las páginas escaneadas que forman el artículo. */
const PAGES_OUTPUT = "prp-pages-output";
/** Calidad de ProofreadPage: 3 es «corregida» y 4, «validada». Por debajo es texto sin revisar. */
const MIN_PAGE_QUALITY = 3;

/** Lo que no es texto del artículo: números de página, llamadas y lista de notas, y tablas. */
function wikisourceSkip(element: T.Element): boolean {
  const names = classes(element);
  return (
    ["style", "script", "table", "img", "figure"].includes(element.tagName) ||
    names.includes("pagenum") ||
    names.includes("reference") ||
    names.includes("references") ||
    names.includes("reflist") ||
    names.includes("ws-noexport")
  );
}

/**
 * Un artículo del Grove en Wikisource, a partir del HTML de su API (action=parse). Solo entra si
 * todas sus páginas están al menos corregidas (specs/rag-parte-2.md, «Selección»).
 */
export function wikisourceText(html: string): string {
  const document = parse(html);
  const output = find(document, (e) => classes(e).includes(PAGES_OUTPUT));
  if (output === null) throw new Error("El artículo no tiene texto transcrito del libro");

  const pages: T.Element[] = [];
  const collect = (node: Node) => {
    for (const child of children(node)) {
      if (!isElement(child)) continue;
      if (classes(child).includes("pagenum")) pages.push(child);
      else collect(child);
    }
  };
  collect(output);
  const unchecked = pages.filter(
    (page) => !(Number(attr(page, "data-page-quality")) >= MIN_PAGE_QUALITY),
  );
  if (pages.length === 0 || unchecked.length > 0) {
    throw new Error("El artículo tiene páginas sin corregir en Wikisource");
  }

  const blocks: string[] = [];
  const clean = (text: string) =>
    text
      .replace(/\u200b/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const walk = (node: Node) => {
    // Un artículo de un solo párrafo llega sin <p>: su texto va suelto, mezclado con elementos
    // en línea. Se junta hasta el siguiente bloque.
    let loose: string[] = [];
    const flush = () => {
      const text = clean(loose.join(""));
      if (hasLetters(text)) blocks.push(text);
      loose = [];
    };
    for (const child of children(node)) {
      if (child.nodeName === "#text") {
        loose.push((child as T.TextNode).value);
        continue;
      }
      if (!isElement(child) || wikisourceSkip(child)) continue;
      if (INLINE.has(child.tagName)) {
        loose.push(textOf(child, wikisourceSkip));
        continue;
      }
      flush();
      if (child.tagName in HEADINGS || child.tagName === "p") {
        const text = clean(textOf(child, wikisourceSkip));
        if (hasLetters(text)) {
          blocks.push(child.tagName === "p" ? text : heading(child.tagName, text));
        }
      } else walk(child);
    }
    flush();
  };
  walk(output);
  return blocks.join("\n\n");
}

/** Elementos en línea: su texto sigue el párrafo suelto en el que están. */
const INLINE = new Set([
  "a",
  "abbr",
  "b",
  "big",
  "cite",
  "em",
  "i",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "u",
]);
