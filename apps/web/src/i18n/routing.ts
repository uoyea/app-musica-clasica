import { DEFAULT_LOCALE, LOCALES, PAGE_PATHS } from "@music/schemas";
import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
  // Abrir un enlace a otro idioma no cambia el de la persona: solo cuenta elegirlo (F-19).
  // La cookie la escribe el selector y la lee src/proxy.ts.
  localeCookie: false,
  // Sin la cabecera Link de next-intl: pondría hreflang en todas las páginas, también en las que no
  // se indexan, y con el dominio de la petición. Cada página pública los pone en sus metadatos.
  alternateLinks: false,
  // La carpeta de cada página va en inglés; su dirección pública, en cada idioma.
  pathnames: {
    "/": "/",
    "/sign-in": PAGE_PATHS.signIn,
    "/onboarding": PAGE_PATHS.onboarding,
    "/profile": PAGE_PATHS.profile,
    "/privacy": PAGE_PATHS.privacy,
    "/terms": PAGE_PATHS.terms,
    "/admin": PAGE_PATHS.adminOverview,
    "/admin/users": PAGE_PATHS.adminUsers,
    "/admin/logs": PAGE_PATHS.adminLogs,
    "/admin/batches": PAGE_PATHS.adminBatches,
    "/search": PAGE_PATHS.search,
    "/work/[slug]": {
      es: `${PAGE_PATHS.work.es}/[slug]`,
      ca: `${PAGE_PATHS.work.ca}/[slug]`,
    },
    "/composer/[slug]": {
      es: `${PAGE_PATHS.composer.es}/[slug]`,
      ca: `${PAGE_PATHS.composer.ca}/[slug]`,
    },
  },
});
