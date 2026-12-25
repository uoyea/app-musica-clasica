import { LOCALE_COOKIE, LocaleSchema } from "@music/schemas";
import createMiddleware from "next-intl/middleware";
import { type NextRequest, NextResponse } from "next/server";
import { routing } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

/** Envía "/" al idioma elegido en la app o, si no hay, al del navegador. */
export default function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/") {
    const chosen = LocaleSchema.safeParse(request.cookies.get(LOCALE_COOKIE)?.value);
    if (chosen.success) return NextResponse.redirect(new URL(`/${chosen.data}`, request.url));
  }
  return intlMiddleware(request);
}

export const config = {
  // Todo menos la API, los archivos internos de Next.js y los que llevan extensión.
  matcher: "/((?!api/|_next|_vercel|.*\\..*).*)",
};
