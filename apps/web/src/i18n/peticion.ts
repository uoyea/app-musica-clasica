import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { rutas } from "./rutas";

export default getRequestConfig(async ({ requestLocale }) => {
  const pedido = await requestLocale;
  const locale = hasLocale(rutas.locales, pedido) ? pedido : rutas.defaultLocale;
  return { locale, messages: (await import(`../../messages/${locale}.json`)).default };
});
