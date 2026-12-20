import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { COLORS, APP_NAME } from "@/config/brand";
import { routing } from "@/i18n/routing";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/** Página autónoma, sin CSS ni JS externos: el service worker la guarda y la sirve sin red. */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return new Response(null, { status: 404 });
  const t = await getTranslations({ locale, namespace: "Offline" });
  const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${t("title")} · ${APP_NAME[locale]}</title>
<style>
body{margin:0;min-height:100dvh;display:grid;place-content:center;gap:1rem;padding:1.5rem;box-sizing:border-box;text-align:center;font-family:system-ui,sans-serif;background:${COLORS.paper};color:${COLORS.ink}}
h1,p{margin:0}
a{justify-self:center;padding:.75rem 1.5rem;border-radius:.5rem;background:${COLORS.burgundy};color:${COLORS.paper};text-decoration:none}
@media(prefers-color-scheme:dark){body{background:${COLORS.ink};color:${COLORS.paper}}}
</style>
</head>
<body>
<h1>${t("title")}</h1>
<p>${t("text")}</p>
<a href="">${t("retry")}</a>
</body>
</html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
