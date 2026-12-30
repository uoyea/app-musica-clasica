import { LOCALES, type Locale } from "./locale.js";

/** Direcciones públicas de las páginas fijas, sin el prefijo del idioma. Las comparten web y API. */
export const PAGE_PATHS = {
  signIn: { es: "/entrar", ca: "/entrar" },
  onboarding: { es: "/bienvenida", ca: "/benvinguda" },
  profile: { es: "/perfil", ca: "/perfil" },
  privacy: { es: "/privacidad", ca: "/privacitat" },
  terms: { es: "/condiciones", ca: "/condicions" },
  adminOverview: { es: "/administracion", ca: "/administracio" },
  adminUsers: { es: "/administracion/usuarios", ca: "/administracio/usuaris" },
  adminLogs: { es: "/administracion/logs", ca: "/administracio/logs" },
  adminRequests: { es: "/administracion/peticiones", ca: "/administracio/peticions" },
  search: { es: "/buscar", ca: "/cercar" },
  /** Van seguidas de la parte legible y el código corto: /es/obra/beethoven-sinfonia-5-x7k2p. */
  work: { es: "/obra", ca: "/obra" },
  composer: { es: "/compositor", ca: "/compositor" },
} as const satisfies Record<string, Record<Locale, string>>;
export type PageName = keyof typeof PAGE_PATHS;

export function pagePath(page: PageName, locale: Locale): string {
  return `/${locale}${PAGE_PATHS[page][locale]}`;
}

const MAX_RETURN_PATH = 1024;
const LOCALIZED_PATH = new RegExp(`^/(${LOCALES.join("|")})(/(?!/).*)?$`);
// Los navegadores convierten "\" en "/" y quitan tabuladores y saltos de línea.
const UNSAFE_CHARS = /[\\\p{Cc}]/u;

/**
 * Página a la que volver tras entrar. Solo vale una ruta de la propia app; con cualquier otra cosa
 * devuelve null. Evita que un enlace use el acceso para llevar a otra web.
 */
export function toSafeReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_RETURN_PATH || UNSAFE_CHARS.test(value)) {
    return null;
  }
  if (!value.startsWith("/")) return null;
  const base = "http://app.invalid";
  if (!URL.canParse(value, base)) return null;
  const url = new URL(value, base);
  if (url.origin !== base || !LOCALIZED_PATH.test(url.pathname)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** La misma dirección en otro idioma. `path` tiene que venir de `toSafeReturnPath`. */
export function switchPathLocale(path: string, locale: Locale): string {
  const [, , rest = "", tail = ""] = /^\/([^/?#]+)([^?#]*)(.*)$/s.exec(path) ?? [];
  const page = Object.values(PAGE_PATHS).find((paths) =>
    LOCALES.some((candidate) => paths[candidate] === rest),
  );
  return `/${locale}${page?.[locale] ?? rest}${tail}`;
}
