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
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useId, useState } from "react";
import { searchCatalog } from "@/lib/catalog";
import { SheetTag } from "./sheet-tag";

/** Lo que ha respondido la API para un texto. */
type Answer = { query: string; lists: SearchResult | "error" };

/** La página de resultados (F-02): compositores y obras en listas separadas, de 20 en 20. */
export function SearchResults() {
  const t = useTranslations("Search");
  const locale = useLocale() as Locale;
  const query = (useSearchParams().get("q") ?? "").trim().slice(0, SEARCH_LIMITS.maxLength);
  const tooShort = query.length < SEARCH_LIMITS.minLength;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [loadingMore, setLoadingMore] = useState<keyof SearchResult | null>(null);

  useEffect(() => {
    if (tooShort) return;
    const controller = new AbortController();
    searchCatalog({ q: query, locale }, controller.signal).then(
      (lists) => setAnswer({ query, lists }),
      () => {
        if (!controller.signal.aborted) setAnswer({ query, lists: "error" });
      },
    );
    return () => controller.abort();
  }, [query, tooShort, locale]);

  // null mientras no ha llegado la respuesta del texto de la dirección.
  const current = answer?.query === query ? answer.lists : null;

  async function more(type: keyof SearchResult) {
    if (current === null || current === "error") return;
    setLoadingMore(type);
    try {
      const page = await searchCatalog({
        q: query,
        locale,
        type,
        offset: current[type].items.length,
      });
      setAnswer((previous) => {
        if (previous?.query !== query || previous.lists === "error") return previous;
        const list = previous.lists[type];
        const items = [...list.items, ...page[type].items];
        return {
          query,
          lists: { ...previous.lists, [type]: { items, hasMore: page[type].hasMore } },
        };
      });
    } catch {
      setAnswer({ query, lists: "error" });
    } finally {
      setLoadingMore(null);
    }
  }

  if (tooShort) {
    return <p className="text-soft">{t("tooShort", { min: SEARCH_LIMITS.minLength })}</p>;
  }

  return (
    <>
      <h1 className="font-display text-3xl">{t("title", { query })}</h1>
      {current === null && <p className="text-soft">{t("loading")}</p>}
      {current === "error" && (
        <p role="alert" className="text-alert">
          {t("failed")}
        </p>
      )}
      {current !== null &&
        current !== "error" &&
        (current.composers.items.length + current.works.items.length === 0 ? (
          <div className="flex flex-col gap-1">
            <p>{t("empty", { query })}</p>
            <p className="text-soft">{t("emptyHint")}</p>
          </div>
        ) : (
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
        ))}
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
