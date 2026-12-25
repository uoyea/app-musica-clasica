"use client";

import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";

const signInUrl = (returnTo: string) =>
  `/api/auth/google?${new URLSearchParams({ returnTo }).toString()}`;

/**
 * Con el estilo de la app y la G de Google en sus colores sobre blanco, como piden sus normas.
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
        compact ? "min-h-10 pr-4 pl-1.5 text-sm" : "min-h-13 w-full gap-3 shadow-md"
      }`}
    >
      <span
        className={`flex items-center justify-center rounded-full bg-white ${compact ? "size-7" : "size-9"}`}
      >
        <GoogleLogo className={compact ? "size-4" : "size-4.5"} />
      </span>
      {t("signIn")}
    </a>
  );
}

function GoogleLogo({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
