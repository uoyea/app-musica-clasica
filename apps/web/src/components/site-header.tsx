import type { Locale } from "@music/schemas";
import { APP_NAME } from "@/config/brand";
import { Link } from "@/i18n/navigation";
import { AccountMenu } from "./account-menu";
import { LocaleSwitcher } from "./locale-switcher";

export function SiteHeader({ locale }: { locale: Locale }) {
  return (
    <header className="border-line border-b">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-8">
        <Link
          href="/"
          aria-label={APP_NAME[locale]}
          className="focus-ring mr-auto flex items-center gap-2.5 rounded-md"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- es un SVG */}
          <img src="/favicon.svg" alt="" className="size-10" />
          <span className="font-display hidden text-xl sm:inline">{APP_NAME[locale]}</span>
        </Link>
        <LocaleSwitcher />
        <AccountMenu />
      </div>
    </header>
  );
}
