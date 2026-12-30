"use client";

import type { Facet, FacetKind, FacetList } from "@music/schemas";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { loadFacets } from "@/lib/catalog";
import { Icon } from "./icon";

const NAMESPACES = {
  scoring: "Scorings",
  form: "Forms",
  epoch: "Epochs",
  genre: "Genres",
} as const satisfies Record<FacetKind, string>;

/** El nombre de una faceta en el idioma de la app. */
export function useFacetName() {
  const scorings = useTranslations(NAMESPACES.scoring);
  const forms = useTranslations(NAMESPACES.form);
  const epochs = useTranslations(NAMESPACES.epoch);
  const genres = useTranslations(NAMESPACES.genre);
  return (facet: Facet): string => {
    switch (facet.kind) {
      case "scoring":
        return scorings(facet.value);
      case "form":
        return forms(facet.value);
      case "epoch":
        return epochs(facet.value);
      case "genre":
        return genres(facet.value);
    }
  };
}

/** Los filtros que se aplican, cada uno con su botón para quitarlo (specs/facetas.md). */
export function ActiveFilters({
  facets,
  onRemove,
}: {
  facets: Facet[];
  onRemove: (facet: Facet) => void;
}) {
  const t = useTranslations("Search");
  const name = useFacetName();
  if (facets.length === 0) return null;
  return (
    <ul aria-label={t("activeFilters")} className="flex flex-wrap gap-2">
      {facets.map((facet) => (
        <li key={`${facet.kind}:${facet.value}`}>
          <button
            type="button"
            onClick={() => onRemove(facet)}
            aria-label={t("removeFilter", { name: name(facet) })}
            className="focus-ring border-accent text-accent hover:bg-tint inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold"
          >
            {name(facet)}
            <Icon name="close" className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}

const SELECT = "border-control bg-raised min-h-11 rounded-full border px-3 text-sm font-semibold";

/**
 * Elegir filtros a mano: uno de forma, época y género, y los instrumentos y voces que se quieran.
 * Cada opción dice cuántas obras del catálogo la tienen.
 */
export function FilterPicker({
  chosen,
  onAdd,
}: {
  chosen: Facet[];
  onAdd: (facet: Facet) => void;
}) {
  const t = useTranslations("Search");
  const name = useFacetName();
  const [list, setList] = useState<FacetList | "error" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadFacets(controller.signal).then(setList, () => {
      if (!controller.signal.aborted) setList("error");
    });
    return () => controller.abort();
  }, []);

  if (list === null) return null;
  if (list === "error") return <p className="text-soft text-sm">{t("filtersFailed")}</p>;

  const picker = (kind: FacetKind) => {
    const current = kind === "scoring" ? undefined : chosen.find((facet) => facet.kind === kind);
    const options = list[kind].filter(
      (entry) =>
        kind !== "scoring" ||
        !chosen.some((facet) => facet.kind === kind && facet.value === entry.value),
    );
    return (
      <label className="flex flex-col gap-1 text-xs font-semibold">
        {t(kind)}
        <select
          className={SELECT}
          value={current?.value ?? ""}
          onChange={(event) => {
            if (event.target.value !== "") onAdd({ kind, value: event.target.value } as Facet);
          }}
        >
          <option value="">{kind === "scoring" ? t("addScoring") : t("any")}</option>
          {options.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {t("facetOption", {
                name: name({ kind, value: entry.value } as Facet),
                count: entry.count,
              })}
            </option>
          ))}
        </select>
      </label>
    );
  };

  return (
    <details className="border-line rounded-2xl border px-4 py-2">
      <summary className="focus-ring flex min-h-11 cursor-pointer items-center font-semibold">
        {t("filters")}
      </summary>
      <div className="grid gap-3 pb-2 sm:grid-cols-2">
        {picker("scoring")}
        {picker("form")}
        {picker("epoch")}
        {picker("genre")}
      </div>
    </details>
  );
}
