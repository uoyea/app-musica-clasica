"use client";

import { LOCALES, type Locale } from "@music/schemas";
import { useLocale, useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import type { MouseEvent } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { updateMe } from "@/lib/account";
import { rememberLocale } from "@/lib/locale-cookie";
import { useSession } from "@/lib/use-session";

/** Cambia de idioma en la misma página y lo recuerda en el navegador y, con sesión, en la cuenta. */
export function LocaleSwitcher() {
  const t = useTranslations("Languages");
  const current = useLocale();
  const router = useRouter();
  // Con las fichas, la ruta es una plantilla (/work/[slug]) y hacen falta sus parámetros.
  const pathname = usePathname();
  const params = useParams<{ slug?: string }>();
  // El tipo no puede saber qué plantilla lleva parámetros, de ahí el cast. El slug sigue en el
  // idioma anterior: la ficha redirige al del nuevo.
  const href = (
    params.slug === undefined ? { pathname } : { pathname, params: { slug: params.slug } }
  ) as Extract<Parameters<typeof router.replace>[0], object>;
  const session = useSession();

  function choose(event: MouseEvent, locale: Locale) {
    event.preventDefault();
    if (locale === current) return;
    rememberLocale(locale);
    if (session.status === "user" && !session.me.onboardingPending) {
      // Si falla, el idioma cambia igual en este navegador.
      updateMe({ locale }).catch(() => undefined);
    }
    const query = Object.fromEntries(new URLSearchParams(window.location.search));
    router.replace({ ...href, query }, { locale });
  }

  return (
    <div
      role="group"
      aria-label={t("label")}
      className="border-control flex overflow-hidden rounded-full border text-xs font-semibold"
    >
      {LOCALES.map((locale) => (
        <Link
          key={locale}
          href={href}
          locale={locale}
          hrefLang={locale}
          lang={locale}
          aria-label={t(locale)}
          aria-current={locale === current ? "true" : undefined}
          onClick={(event) => choose(event, locale)}
          className="focus-ring aria-[current]:bg-text aria-[current]:text-page flex min-h-10 min-w-10 items-center justify-center uppercase -outline-offset-2!"
        >
          {locale}
        </Link>
      ))}
    </div>
  );
}
