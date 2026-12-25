import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export function SiteFooter() {
  const t = useTranslations("Footer");
  return (
    <footer className="border-line text-soft border-t text-sm">
      <nav
        aria-label={t("label")}
        className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-6 px-4 py-3 sm:justify-start sm:px-8"
      >
        <Link href="/privacy" className="focus-ring hover:text-text rounded-sm py-2">
          {t("privacy")}
        </Link>
        <Link href="/terms" className="focus-ring hover:text-text rounded-sm py-2">
          {t("terms")}
        </Link>
      </nav>
    </footer>
  );
}
