"use client";

import {
  type ComposerSummary,
  type Locale,
  SEARCH_LIMITS,
  type SearchResult,
  type WorkSummary,
  composerPath,
  workPath,
} from "@music/schemas";
import { useLocale, useTranslations } from "next-intl";
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useId, useState } from "react";
import { searchCatalog } from "@/lib/catalog";
import {
  type SearchFilters,
  addFacet,
  facetsFromParams,
  removeFacet,
  searchParamsFor,
} from "@/lib/search-filters";
import { ActiveFilters, FilterPicker, useFacetName } from "./search-filters";
import { SheetTag } from "./sheet-tag";

/** Las dos listas de resultados. */
type Lists = Pick<SearchResult, "works" | "composers">;

/** Lo que ha respondido la API para una dirección (texto y filtros). */
type Answer = { key: string; lists: SearchResult | "error" };

/**
 * La página de resultados (F-02): compositores y obras en listas separadas, de 20 en 20, con los
 * filtros por facetas (specs/facetas.md) en la dirección.
 */
export function SearchResults() {
  const t = useTranslations("Search");
  const name = useFacetName();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = facetsFromParams(searchParams);
  const query = filters.q.slice(0, SEARCH_LIMITS.maxLength);
  const key = searchParamsFor(filters).toString();
  const tooShort = query.length < SEARCH_LIMITS.minLength && filters.chosen.length === 0;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [loadingMore, setLoadingMore] = useState<keyof Lists | null>(null);

  useEffect(() => {
    if (tooShort) return;
    const controller = new AbortController();
    const current = facetsFromParams(new URLSearchParams(key));
    searchCatalog({ q: current.q, locale, filters: current }, controller.signal).then(
      (lists) => setAnswer({ key, lists }),
      () => {
        if (!controller.signal.aborted) setAnswer({ key, lists: "error" });
      },
    );
    return () => controller.abort();
  }, [key, tooShort, locale]);

  // null mientras no ha llegado la respuesta de la dirección actual.
  const current = answer?.key === key ? answer.lists : null;

  const go = (next: SearchFilters) => router.push(`${pathname}?${searchParamsFor(next)}`);

  async function more(type: keyof Lists) {
    if (current === null || current === "error") return;
    setLoadingMore(type);
    try {
      const page = await searchCatalog({
        q: query,
        locale,
        type,
        offset: current[type].items.length,
        filters,
      });
      setAnswer((previous) => {
        if (previous?.key !== key || previous.lists === "error") return previous;
        const list = previous.lists[type];
        const items = [...list.items, ...page[type].items];
        return {
          key,
          lists: { ...previous.lists, [type]: { items, hasMore: page[type].hasMore } },
        };
      });
    } catch {
      setAnswer({ key, lists: "error" });
    } finally {
      setLoadingMore(null);
    }
  }

  if (tooShort) {
    return <p className="text-soft">{t("tooShort", { min: SEARCH_LIMITS.minLength })}</p>;
  }

  const recognized = current !== null && current !== "error" ? current.recognized : [];
  const active = [...recognized, ...filters.chosen];

  return (
    <>
      <h1 className="font-display text-3xl">
        {query === "" ? t("filteredTitle") : t("title", { query })}
      </h1>
      <ActiveFilters facets={active} onRemove={(facet) => go(removeFacet(filters, facet))} />
      <FilterPicker chosen={filters.chosen} onAdd={(facet) => go(addFacet(filters, facet))} />
      {current === null && <p className="text-soft">{t("loading")}</p>}
      {current === "error" && (
        <p role="alert" className="text-alert">
          {t("failed")}
        </p>
      )}
      {current !== null &&
        current !== "error" &&
        current.composers.items.length + current.works.items.length === 0 &&
        current.blockedBy === null && (
          <div className="flex flex-col gap-1">
            <p>{t("empty", { query })}</p>
            <p className="text-soft">{t("emptyHint")}</p>
          </div>
        )}
      {current !== null && current !== "error" && (
        <>
          <ResultList
            title={t("composers")}
            items={current.composers.items}
            hasMore={current.composers.hasMore}
            loading={loadingMore === "composers"}
            onMore={() => more("composers")}
            render={(composer: ComposerSummary) => (
              <NextLink
                href={composerPath(locale, composer.slug, composer.code)}
                className="focus-ring hover:bg-tint flex px-1 py-3"
              >
                {composer.name}
              </NextLink>
            )}
          />
          {current.works.items.length === 0 && current.blockedBy !== null && (
            <div className="flex flex-col items-start gap-2">
              <p>{t("blockedBy", { name: name(current.blockedBy) })}</p>
              <button
                type="button"
                className="btn-outline"
                onClick={() => go(removeFacet(filters, current.blockedBy!))}
              >
                {t("removeBlocking", { name: name(current.blockedBy) })}
              </button>
            </div>
          )}
          <ResultList
            title={t("works")}
            items={current.works.items}
            hasMore={current.works.hasMore}
            loading={loadingMore === "works"}
            onMore={() => more("works")}
            render={(work: WorkSummary) => (
              <NextLink
                href={workPath(locale, work.slug, work.code)}
                className="focus-ring hover:bg-tint flex items-center justify-between gap-3 px-1 py-3"
              >
                <span className="flex flex-col">
                  <span>{work.title}</span>
                  <span className="text-soft text-sm">{work.composer.name}</span>
                </span>
                <SheetTag hasSheet={work.hasSheet} />
              </NextLink>
            )}
          />
        </>
      )}
    </>
  );
}

function ResultList<T extends { code: string }>({
  title,
  items,
  hasMore,
  loading,
  onMore,
  render,
}: {
  title: string;
  items: T[];
  hasMore: boolean;
  loading: boolean;
  onMore: () => void;
  render: (item: T) => ReactNode;
}) {
  const t = useTranslations("Search");
  const headingId = useId();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="font-display text-2xl">
        {title}
      </h2>
      <ul className="divide-line border-line divide-y border-y">
        {items.map((item) => (
          <li key={item.code}>{render(item)}</li>
        ))}
      </ul>
      {hasMore && (
        <button
          type="button"
          disabled={loading}
          onClick={onMore}
          className="btn-outline self-center"
        >
          {loading ? t("loading") : t("more")}
        </button>
      )}
    </section>
  );
}
