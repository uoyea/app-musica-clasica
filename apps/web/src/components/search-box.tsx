"use client";

import {
  type Locale,
  SEARCH_LIMITS,
  type SearchResult,
  composerPath,
  pagePath,
  workPath,
} from "@music/schemas";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { searchCatalog } from "@/lib/catalog";
import { Icon } from "./icon";
import { SheetTag } from "./sheet-tag";

/** Lo que se espera desde la última tecla antes de buscar. */
const TYPING_PAUSE_MS = 250;
const MAX_COMPOSERS = 3;
const MAX_WORKS = 5;

/** La respuesta de la API, con el texto que la pidió. */
type Answer = { text: string; result: SearchResult } | { text: string; result: "error" };

interface Option {
  id: string;
  href: string;
  label: string;
  detail?: string;
  /** Solo en las obras: si ya tienen ficha. */
  hasSheet?: boolean;
}

/** El buscador de la cabecera (F-02): sugiere obras y compositores mientras se escribe. */
export function SearchBox() {
  const t = useTranslations("Search");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const listId = useId();
  const [query, setQuery] = useState(() =>
    pathname === pagePath("search", locale) ? (params.get("q") ?? "") : "",
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const container = useRef<HTMLFormElement>(null);

  const text = query.trim();
  const searchable = text.length >= SEARCH_LIMITS.minLength;

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchCatalog({ q: text, locale }, controller.signal).then(
        (result) => setAnswer({ text, result }),
        () => {
          if (!controller.signal.aborted) setAnswer({ text, result: "error" });
        },
      );
    }, TYPING_PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, searchable, locale]);

  // Mientras llega la respuesta del texto nuevo se siguen viendo las sugerencias anteriores.
  const loading = searchable && answer?.text !== text;
  const failed = !loading && answer?.result === "error";
  const result = answer !== null && answer.result !== "error" ? answer.result : null;

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  const resultsHref = `${pagePath("search", locale)}?${new URLSearchParams({ q: text })}`;
  const composers: Option[] =
    result !== null
      ? result.composers.items.slice(0, MAX_COMPOSERS).map((composer) => ({
          id: `${listId}-c-${composer.code}`,
          href: composerPath(locale, composer.slug, composer.code),
          label: composer.name,
        }))
      : [];
  const works: Option[] =
    result !== null
      ? result.works.items.slice(0, MAX_WORKS).map((work) => ({
          id: `${listId}-w-${work.code}`,
          href: workPath(locale, work.slug, work.code),
          label: work.title,
          detail: work.composer.name,
          hasSheet: work.hasSheet,
        }))
      : [];
  const all: Option = { id: `${listId}-all`, href: resultsHref, label: t("seeAll") };
  const options = searchable ? [...composers, ...works, all] : [];
  const showList = open && searchable;

  function go(href: string) {
    setOpen(false);
    setActive(-1);
    router.push(href);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!searchable) return;
    go(active >= 0 && options[active] ? options[active].href : resultsHref);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (options.length === 0) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      // De -1 (el campo) a la última opción, y vuelta a empezar.
      const states = options.length + 1;
      setActive((current) => ((current + 1 + step + states) % states) - 1);
    } else if (event.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  const renderOption = (option: Option) => {
    const index = options.indexOf(option);
    return (
      <li
        key={option.id}
        id={option.id}
        role="option"
        aria-selected={index === active}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => go(option.href)}
        className="aria-selected:bg-tint hover:bg-tint flex cursor-pointer items-center justify-between gap-3 px-4 py-2"
      >
        <span className="flex flex-col">
          <span>{option.label}</span>
          {option.detail && <span className="text-soft text-sm">{option.detail}</span>}
        </span>
        {option.hasSheet !== undefined && <SheetTag hasSheet={option.hasSheet} />}
      </li>
    );
  };

  return (
    <form
      ref={container}
      role="search"
      onSubmit={submit}
      className="relative order-last w-full sm:order-none sm:w-auto sm:max-w-md sm:flex-1"
    >
      <label className="border-control bg-raised focus-within:outline-accent flex min-h-11 items-center gap-2 rounded-full border px-4 focus-within:outline-2 focus-within:outline-offset-2">
        <Icon name="search" className="text-soft size-5 shrink-0" />
        <span className="sr-only">{t("label")}</span>
        <input
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? options[active]?.id : undefined}
          value={query}
          maxLength={SEARCH_LIMITS.maxLength}
          placeholder={t("placeholder")}
          enterKeyHint="search"
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent py-2 outline-none [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {showList && (
        <div className="border-line bg-raised absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border shadow-lg">
          <ul id={listId} role="listbox" aria-label={t("label")} className="py-2">
            {composers.length > 0 && (
              <li role="presentation" className="eyebrow px-4 pt-1 pb-1">
                {t("composers")}
              </li>
            )}
            {composers.map(renderOption)}
            {works.length > 0 && (
              <li role="presentation" className="eyebrow px-4 pt-2 pb-1">
                {t("works")}
              </li>
            )}
            {works.map(renderOption)}
            {renderOption(all)}
          </ul>
          <p aria-live="polite" className="text-soft px-4 pb-2 text-sm empty:hidden">
            {loading && result === null
              ? t("loading")
              : failed
                ? t("failed")
                : !loading && composers.length + works.length === 0
                  ? t("noSuggestions")
                  : ""}
          </p>
        </div>
      )}
    </form>
  );
}
