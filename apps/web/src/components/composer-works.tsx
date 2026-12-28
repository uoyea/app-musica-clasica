"use client";

import {
  type ComposerDetail,
  type ComposerWorks,
  type Locale,
  type WorkGroup,
  workPath,
} from "@music/schemas";
import { useLocale, useTranslations } from "next-intl";
import NextLink from "next/link";
import { useState } from "react";
import { loadComposerWorks } from "@/lib/catalog";
import { SheetTag } from "./sheet-tag";

type Shown = { group: WorkGroup; items: ComposerWorks["items"]; hasMore: boolean };

/** Las obras de un compositor, por género y de 20 en 20, primero las destacadas (F-02). */
export function ComposerWorksList({
  code,
  groups,
  initial,
}: {
  code: string;
  groups: ComposerDetail["groups"];
  initial: { group: WorkGroup; page: ComposerWorks };
}) {
  const t = useTranslations("Composer");
  const tSearch = useTranslations("Search");
  const tGenres = useTranslations("Genres");
  const locale = useLocale() as Locale;
  const [shown, setShown] = useState<Shown>({ group: initial.group, ...initial.page });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function load(group: WorkGroup, offset: number) {
    setLoading(true);
    setFailed(false);
    try {
      const page = await loadComposerWorks(code, locale, group, offset);
      setShown((current) => ({
        group,
        items: offset === 0 ? page.items : [...current.items, ...page.items],
        hasMore: page.hasMore,
      }));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {groups.length > 1 && (
        <div role="group" aria-label={t("works")} className="flex flex-wrap gap-2">
          {groups.map(({ group, count }) => (
            <button
              key={group}
              type="button"
              aria-pressed={group === shown.group}
              disabled={loading}
              onClick={() => group !== shown.group && load(group, 0)}
              className="focus-ring border-control aria-pressed:bg-text aria-pressed:text-page min-h-10 rounded-full border px-4 text-sm"
            >
              {tGenres(group)} <span className="opacity-70">({count})</span>
            </button>
          ))}
        </div>
      )}
      <ul className="divide-line border-line divide-y border-y">
        {shown.items.map((work) => (
          <li key={work.code}>
            <NextLink
              href={workPath(locale, work.slug, work.code)}
              className="focus-ring hover:bg-tint flex items-center justify-between gap-3 px-1 py-3"
            >
              <span>{work.title}</span>
              <SheetTag hasSheet={work.hasSheet} />
            </NextLink>
          </li>
        ))}
      </ul>
      {failed && (
        <p role="alert" className="text-alert text-sm">
          {t("failed")}
        </p>
      )}
      {shown.hasMore && (
        <button
          type="button"
          disabled={loading}
          onClick={() => load(shown.group, shown.items.length)}
          className="btn-outline self-center"
        >
          {loading ? t("loading") : tSearch("more")}
        </button>
      )}
    </div>
  );
}
