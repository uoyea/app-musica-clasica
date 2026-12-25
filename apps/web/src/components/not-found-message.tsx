"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** Lo que ve quien abre una página que no existe o que no es para él. No da ninguna pista más. */
export function NotFoundMessage() {
  const t = useTranslations("NotFound");
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center gap-4 px-5 py-16 text-center">
      <h1 className="font-display text-3xl">{t("title")}</h1>
      <p className="text-soft">{t("text")}</p>
      <Link href="/" className="btn-outline">
        {t("home")}
      </Link>
    </main>
  );
}
