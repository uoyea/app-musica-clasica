"use client";

import { LOCALES, type Locale } from "@music/schemas";
import { useLocale, useTranslations } from "next-intl";
import type { MouseEvent } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { updateMe } from "@/lib/account";
import { rememberLocale } from "@/lib/locale-cookie";
import { useSession } from "@/lib/use-session";

/** Cambia de idioma en la misma página y lo recuerda en el navegador y, con sesión, en la cuenta. */
export function LocaleSwitcher() {
  const t = useTranslations("Languages");
  const current = useLocale();
  const pathname = usePathname();
  const router = useRouter();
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
    router.replace({ pathname, query }, { locale });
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
          href={pathname}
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
