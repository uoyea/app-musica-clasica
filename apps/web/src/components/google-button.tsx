"use client";

import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";

const signInUrl = (returnTo: string) =>
  `/api/auth/google?${new URLSearchParams({ returnTo }).toString()}`;

/**
 * Con el estilo de la app y sin el logo de Google, por decisión del autor.
 * Al volver de Google se abre `returnTo` o, si no se indica, la página actual.
 */
export function GoogleButton({
  returnTo,
  compact = false,
}: {
  returnTo?: string;
  compact?: boolean;
}) {
  const t = useTranslations("Account");
  const pathname = usePathname();

  // Los parámetros de la dirección solo se saben en el navegador.
  function addSearch(event: MouseEvent<HTMLAnchorElement>) {
    if (returnTo === undefined) {
      event.currentTarget.href = signInUrl(pathname + window.location.search);
    }
  }

  return (
    <a
      href={signInUrl(returnTo ?? pathname)}
      onClick={addSearch}
      className={`btn-primary whitespace-nowrap ${
        compact ? "min-h-10 px-4 text-sm" : "min-h-13 w-full shadow-md"
      }`}
    >
      {t("signIn")}
    </a>
  );
}
