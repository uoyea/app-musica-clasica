import type { Locale } from "@music/schemas";
import { Suspense } from "react";
import { APP_NAME } from "@/config/brand";
import { Link } from "@/i18n/navigation";
import { AccountMenu } from "./account-menu";
import { LocaleSwitcher } from "./locale-switcher";
import { Logo } from "./logo";
import { SearchBox } from "./search-box";

export function SiteHeader({ locale }: { locale: Locale }) {
  return (
    <header className="border-line border-b">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3 sm:gap-3 sm:px-8">
        <Link
          href="/"
          aria-label={APP_NAME[locale]}
          className="focus-ring mr-auto shrink-0 rounded-md"
        >
          <Logo version="symbol" className="block w-14 sm:hidden" />
          <Logo version="horizontal" className="hidden w-48 sm:block" />
        </Link>
        {/* En el móvil baja a su propia fila; lee la URL, por eso va en Suspense. */}
        <Suspense
          fallback={
            <div className="order-last min-h-11 w-full sm:order-none sm:w-auto sm:flex-1" />
          }
        >
          <SearchBox />
        </Suspense>
        <LocaleSwitcher />
        <AccountMenu />
      </div>
    </header>
  );
}
