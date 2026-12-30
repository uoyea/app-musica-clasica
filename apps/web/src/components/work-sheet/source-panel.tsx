"use client";

import type { Citation, SheetSource } from "@music/schemas";
import { useTranslations } from "next-intl";
import {
  type CSSProperties,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "../icon";
import { SourceDetails } from "./source-details";

type Open = (trigger: HTMLElement, citations: Citation[]) => void;

const PanelContext = createContext<Open>(() => {});

/** En escritorio el panel sale junto a la afirmación; en el móvil, desde abajo. */
const DESKTOP = "(min-width: 640px)";
const PANEL_WIDTH = 384;
const MARGIN = 16;

/**
 * El panel con las fuentes de una afirmación o un dato (specs/ficha-pagina.md). Es un `<dialog>`
 * modal: Escape lo cierra y el foco no se escapa. Al cerrarlo, el foco vuelve a la afirmación.
 */
export function SourcePanelProvider({
  sources,
  children,
}: {
  sources: SheetSource[];
  children: ReactNode;
}) {
  const t = useTranslations("WorkSheet");
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const [citations, setCitations] = useState<Citation[] | null>(null);
  const [position, setPosition] = useState<CSSProperties | undefined>(undefined);

  const open = useCallback<Open>((element, cited) => {
    trigger.current = element;
    setPosition(nextTo(element));
    setCitations(cited);
  }, []);

  useEffect(() => {
    if (citations !== null && !dialog.current?.open) dialog.current?.showModal();
  }, [citations]);

  const close = () => dialog.current?.close();
  const onClose = () => {
    setCitations(null);
    trigger.current?.focus();
  };

  const byId = new Map(sources.map((source) => [source.id, source]));
  const items = (citations ?? []).flatMap((citation) => {
    const source = byId.get(citation.sourceId);
    return source ? [{ source, section: citation.section }] : [];
  });

  return (
    <PanelContext value={open}>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby="source-panel-title"
        onClose={onClose}
        // Tocar fuera (el fondo es el propio dialog) también lo cierra.
        onClick={(event) => event.target === dialog.current && close()}
        style={position}
        className="bg-raised text-text border-line backdrop:bg-ink/40 fixed inset-x-0 top-auto bottom-0 m-0 max-h-[80dvh] w-full max-w-none overflow-y-auto rounded-t-2xl border p-0 shadow-xl sm:max-h-[70dvh] sm:w-96 sm:rounded-2xl"
      >
        <div className="flex flex-col gap-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between gap-3">
            <h2 id="source-panel-title" className="font-display text-xl">
              {t(items.length > 1 ? "panelTitleMany" : "panelTitle")}
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label={t("close")}
              className="focus-ring hover:bg-tint -m-2 inline-flex size-11 items-center justify-center rounded-full"
            >
              <Icon name="close" />
            </button>
          </div>
          <ul className="flex flex-col gap-4">
            {items.map(({ source, section }) => (
              <li key={`${source.id}-${section}`}>
                <SourceDetails source={source} section={section} />
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </PanelContext>
  );
}

/** En escritorio, debajo de la afirmación o, si no cabe, encima. En el móvil, lo del CSS. */
function nextTo(element: HTMLElement): CSSProperties | undefined {
  if (!window.matchMedia(DESKTOP).matches) return undefined;
  const rect = element.getBoundingClientRect();
  const left = Math.max(MARGIN, Math.min(rect.left, window.innerWidth - PANEL_WIDTH - MARGIN));
  const below = window.innerHeight - rect.bottom;
  return below >= rect.top
    ? { left, top: rect.bottom + 8, bottom: "auto", right: "auto" }
    : { left, bottom: window.innerHeight - rect.top + 8, top: "auto", right: "auto" };
}

/** Una afirmación o un dato que abre el panel con sus fuentes. */
export function Cited({
  citations,
  children,
  className = "",
}: {
  citations: Citation[];
  children: ReactNode;
  className?: string;
}) {
  const open = useContext(PanelContext);
  const t = useTranslations("WorkSheet");
  return (
    <button
      type="button"
      onClick={(event) => open(event.currentTarget, citations)}
      className={`focus-ring hover:bg-tint cursor-pointer rounded-sm text-left decoration-dotted underline-offset-4 hover:underline ${className}`}
    >
      {children}
      <span className="sr-only"> ({t("showSource")})</span>
    </button>
  );
}
