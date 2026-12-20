import createMiddleware from "next-intl/middleware";
import { rutas } from "./i18n/rutas";

// Envía "/" al idioma del navegador: /es o /ca.
export default createMiddleware(rutas);

export const config = {
  // Todo menos los archivos internos de Next.js y los que llevan extensión.
  matcher: "/((?!_next|_vercel|.*\\..*).*)",
};
