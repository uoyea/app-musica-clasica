import { CATALOG_LIMITS, type PortraitDecision, type PortraitLicense } from "./catalog.schemas.js";

/**
 * Reglas de los retratos (specs/precarga-catalogo.md, «Retratos»): solo licencias que permiten el
 * uso comercial, el crédito en texto plano, la revisión a mano de ciertos dominios públicos y la
 * comprobación de que cada archivo es de verdad una imagen admitida.
 */

/** El campo License de Commons: «pd», «cc0», «cc-by-4.0», «cc-by-sa-3.0-de»... */
export function portraitLicense(code: string | undefined): PortraitLicense | null {
  if (code === undefined) return null;
  const value = code.trim().toLowerCase();
  if (value === "pd") return "PUBLIC_DOMAIN";
  if (value === "cc0") return "CC0";
  if (/^cc-by-sa-\d(\.\d)?(-[a-z]{2})?$/.test(value)) return "CC_BY_SA";
  if (/^cc-by-\d(\.\d)?(-[a-z]{2})?$/.test(value)) return "CC_BY";
  return null;
}

/**
 * Dominio público de alguien muerto en 1900 o después, vivo o sin fecha de muerte: puede serlo
 * en Estados Unidos y no en España. No se usa hasta que alguien lo aprueba.
 */
export function needsReview(license: PortraitLicense, deathYear: number | null): boolean {
  return license === "PUBLIC_DOMAIN" && (deathYear === null || deathYear >= 1900);
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** El autor viene en HTML: se guarda en texto plano, sin etiquetas ni entidades. */
export function plainText(html: string | undefined): string | null {
  if (html === undefined) return null;
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
      if (name.startsWith("#x") || name.startsWith("#X")) {
        return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
      }
      if (name.startsWith("#")) return String.fromCodePoint(Number(name.slice(1)));
      return ENTITIES[name.toLowerCase()] ?? entity;
    })
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text === "") return null;
  const max = CATALOG_LIMITS.portraitAuthor;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Los enlaces de licencia de Creative Commons llegan a veces con http: se pasan a https. */
export function licenseUrl(url: string | undefined): string | null {
  if (url === undefined || !URL.canParse(url)) return null;
  const parsed = new URL(url);
  if (parsed.hostname !== "creativecommons.org") return parsed.protocol === "https:" ? url : null;
  parsed.protocol = "https:";
  return parsed.toString();
}

/** El formato real de una imagen por sus primeros bytes. Nada más se admite JPEG, PNG y WebP. */
export function imageFormat(bytes: Uint8Array): "jpg" | "png" | "webp" | null {
  const starts = (...values: number[]) => values.every((value, i) => bytes[i] === value);
  if (starts(0xff, 0xd8, 0xff)) return "jpg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

/** Qué archivo de Commons usar para un compositor, según Wikidata y la lista de retratos. */
export function portraitFile(
  fromWikidata: string | null,
  decision: PortraitDecision | undefined,
): string | null {
  if (decision?.action === "REMOVE") return null;
  if (decision?.action === "REPLACE") return decision.file;
  return fromWikidata;
}

/**
 * Al cargar: ¿se usa ya este retrato? Uno que necesita revisión solo si la lista aprueba
 * exactamente ese archivo. Uno quitado en la lista, nunca.
 */
export function portraitUsable(
  portrait: { commonsFile: string; needsReview: boolean },
  decision: PortraitDecision | undefined,
): "USE" | "PENDING" | "REMOVED" {
  if (decision?.action === "REMOVE") return "REMOVED";
  if (!portrait.needsReview) return "USE";
  if (decision?.action === "REPLACE" && decision.file === portrait.commonsFile) return "USE";
  return decision?.action === "APPROVE" && decision.file === portrait.commonsFile
    ? "USE"
    : "PENDING";
}

/** «http://commons.wikimedia.org/wiki/Special:FilePath/Johann%20Sebastian%20Bach.png» → nombre. */
export function commonsFileFromUri(uri: string): string | null {
  const match = /\/Special:FilePath\/(.+)$/.exec(uri);
  if (match === null) return null;
  try {
    return decodeURIComponent(match[1]!).replace(/_/g, " ");
  } catch {
    return null;
  }
}
