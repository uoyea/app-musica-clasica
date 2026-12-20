import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { COLORES, NOMBRE_APP } from "@/config/marca";
import { rutas } from "@/i18n/rutas";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return rutas.locales.map((locale) => ({ locale }));
}

/** Página autónoma, sin CSS ni JS externos: el service worker la guarda y la sirve sin red. */
export async function GET(_peticion: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(rutas.locales, locale)) return new Response(null, { status: 404 });
  const t = await getTranslations({ locale, namespace: "SinConexion" });
  const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${t("titulo")} · ${NOMBRE_APP[locale]}</title>
<style>
body{margin:0;min-height:100dvh;display:grid;place-content:center;gap:1rem;padding:1.5rem;box-sizing:border-box;text-align:center;font-family:system-ui,sans-serif;background:${COLORES.papel};color:${COLORES.tinta}}
h1,p{margin:0}
a{justify-self:center;padding:.75rem 1.5rem;border-radius:.5rem;background:${COLORES.granate};color:${COLORES.papel};text-decoration:none}
@media(prefers-color-scheme:dark){body{background:${COLORES.tinta};color:${COLORES.papel}}}
</style>
</head>
<body>
<h1>${t("titulo")}</h1>
<p>${t("texto")}</p>
<a href="">${t("reintentar")}</a>
</body>
</html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
