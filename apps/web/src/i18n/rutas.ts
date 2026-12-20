import { IDIOMA_POR_DEFECTO, IDIOMAS } from "@musica/esquemas";
import { defineRouting } from "next-intl/routing";

export const rutas = defineRouting({
  locales: IDIOMAS,
  defaultLocale: IDIOMA_POR_DEFECTO,
  localePrefix: "always",
});
