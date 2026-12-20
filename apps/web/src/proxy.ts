import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

// Envía "/" al idioma del navegador: /es o /ca.
export default createMiddleware(routing);

export const config = {
  // Todo menos los archivos internos de Next.js y los que llevan extensión.
  matcher: "/((?!_next|_vercel|.*\\..*).*)",
};
