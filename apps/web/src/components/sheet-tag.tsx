import { useTranslations } from "next-intl";

/** «En catálogo» si la obra ya tiene ficha, «Ficha nueva» si está por hacer (F-02). */
export function SheetTag({ hasSheet }: { hasSheet: boolean }) {
  const t = useTranslations("Search");
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        hasSheet ? "border-accent text-accent" : "border-line text-soft"
      }`}
    >
      {t(hasSheet ? "inCatalog" : "newSheet")}
    </span>
  );
}
