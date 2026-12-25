"use client";

import { LOG_LEVELS, LOG_SOURCES, type LogDetail, type LogSummary } from "@music/schemas";
import { useFormatter, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef } from "react";
import { useRouter } from "@/i18n/navigation";
import { getLog, listLogs } from "@/lib/admin";
import { type LogFilters, RANGE_CHOICES, parseLogFilters } from "@/lib/admin-filters";
import { useApi } from "@/lib/use-api";
import { Icon } from "../icon";
import { AdminHeader } from "./admin-shell";
import { LevelBadge, Loading, Pagination } from "./admin-common";

const TH = "text-soft border-line border-b px-3 py-2.5 text-left text-xs font-semibold";
const TD = "border-line border-b px-3 py-3 align-top text-sm";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Query = Record<string, string>;

/**
 * Todo lo que se ve aquí puede venir de un navegador cualquiera: se muestra siempre como texto.
 * React escapa cada valor, y aquí no se usa HTML a partir de los datos.
 */
export function AdminLogs() {
  const t = useTranslations("Admin");
  const router = useRouter();
  const params = useSearchParams();
  const filters = parseLogFilters(params);
  const openId = params.get("log");
  const openedHere = useRef(false);
  const key = ["level", "source", "range", "from", "to", "requestId", "page"]
    .map((name) => params.get(name))
    .join("|");
  const { state, reload } = useApi(() => listLogs(filters), key);

  /** Los parámetros de ahora, sin los que se nombran. */
  const current = (...without: string[]): Query =>
    Object.fromEntries([...params.entries()].filter(([name]) => !without.includes(name)));
  const navigate = (query: Query, push = false) => {
    const clean = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== ""));
    const target = { pathname: "/admin/logs" as const, query: clean };
    if (push) router.push(target, { scroll: false });
    else router.replace(target, { scroll: false });
  };

  function setFilters(changes: Query) {
    navigate({ ...current("log", "page"), ...changes });
  }

  function open(id: string) {
    openedHere.current = true;
    navigate({ ...current(), log: id }, true);
  }

  function close() {
    // Si se abrió desde la lista, Atrás vuelve a ella; si se llegó con el enlace, se quita.
    if (openedHere.current) {
      openedHere.current = false;
      router.back();
    } else {
      navigate(current("log"));
    }
  }

  return (
    <>
      <AdminHeader title={t("nav.logs")} intro={t("logs.intro")}>
        <Filters filters={filters} onChange={setFilters} />
      </AdminHeader>
      <section className="pt-4">
        <Loading state={state} onRetry={reload}>
          {(list) => (
            <>
              <p className="text-soft mb-2 text-sm">{t("logs.count", { count: list.total })}</p>
              {list.items.length === 0 ? (
                <p className="text-soft py-8 text-center">{t("logs.empty")}</p>
              ) : (
                <LogList logs={list.items} onOpen={open} />
              )}
              <Pagination
                page={list.page}
                total={list.total}
                onPage={(page) => navigate({ ...current(), page: String(page) })}
              />
            </>
          )}
        </Loading>
      </section>
      {openId !== null && UUID.test(openId) && <Detail id={openId} onClose={close} />}
    </>
  );
}

function Filters({
  filters,
  onChange,
}: {
  filters: LogFilters;
  onChange: (changes: Query) => void;
}) {
  const t = useTranslations("Admin.logs");
  const fieldId = useId();
  const select = "border-control bg-raised min-h-11 rounded-full border px-3 text-sm font-semibold";

  function applyRequestId(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("requestId");
    onChange({ requestId: typeof value === "string" ? value.trim() : "" });
  }

  function applyDays(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onChange({
      range: "custom",
      from: String(form.get("from") ?? ""),
      to: String(form.get("to") ?? ""),
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("level")}
          <select
            className={select}
            value={filters.level ?? ""}
            onChange={(event) => onChange({ level: event.target.value })}
          >
            <option value="">{t("all")}</option>
            {LOG_LEVELS.map((level) => (
              <option key={level} value={level}>
                {t(`levels.${level}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("source")}
          <select
            className={select}
            value={filters.source ?? ""}
            onChange={(event) => onChange({ source: event.target.value })}
          >
            <option value="">{t("allSources")}</option>
            {LOG_SOURCES.map((source) => (
              <option key={source} value={source}>
                {t(`sources.${source}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("range")}
          <select
            className={select}
            value={filters.range}
            onChange={(event) => onChange({ range: event.target.value, from: "", to: "" })}
          >
            {RANGE_CHOICES.map((range) => (
              <option key={range} value={range}>
                {t(`ranges.${range}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {filters.range === "custom" && (
        <form
          key={`${filters.from}|${filters.to}`}
          onSubmit={applyDays}
          className="flex flex-wrap items-end gap-2"
        >
          <label className="flex flex-col gap-1 text-xs font-semibold">
            {t("from")}
            <input type="date" name="from" defaultValue={filters.from} className={select} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            {t("to")}
            <input type="date" name="to" defaultValue={filters.to} className={select} />
          </label>
          <button type="submit" className="btn-outline min-h-11 px-4 text-sm">
            {t("apply")}
          </button>
        </form>
      )}

      <form
        key={filters.requestId ?? ""}
        onSubmit={applyRequestId}
        className="flex gap-2"
        role="search"
      >
        <label htmlFor={fieldId} className="sr-only">
          {t("requestId")}
        </label>
        <span className="border-control bg-raised focus-within:outline-accent flex min-h-11 flex-1 items-center gap-2 rounded-full border px-4 focus-within:outline-2">
          <Icon name="search" className="text-soft size-5" />
          <input
            id={fieldId}
            name="requestId"
            type="search"
            defaultValue={filters.requestId}
            placeholder={t("requestId")}
            maxLength={36}
            className="min-w-0 flex-1 bg-transparent py-2 font-mono text-sm outline-none"
          />
        </span>
        <button type="submit" className="btn-outline min-h-11 px-4 text-sm">
          {t("apply")}
        </button>
      </form>
    </div>
  );
}

function useWhen() {
  const format = useFormatter();
  return (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "medium" });
}

function LogList({ logs, onOpen }: { logs: LogSummary[]; onOpen: (id: string) => void }) {
  const t = useTranslations("Admin.logs");
  const when = useWhen();
  const route = (log: LogSummary) => (log.path ? `${log.method ?? ""} ${log.path}`.trim() : "—");

  return (
    <>
      <ul className="flex flex-col gap-2 md:hidden">
        {logs.map((log) => (
          <li key={log.id}>
            <button
              type="button"
              onClick={() => onOpen(log.id)}
              className="border-line bg-surface hover:bg-tint focus-ring flex w-full cursor-pointer flex-col gap-1.5 rounded-2xl border p-3 text-left"
            >
              <span className="flex flex-wrap items-center gap-2">
                <LevelBadge level={log.level} />
                <span className="text-soft text-xs">
                  {t(`sources.${log.source}`)} · {when(log.createdAt)}
                </span>
              </span>
              <span className="text-sm break-words">{log.message}</span>
              <code className="text-soft text-xs break-all">{route(log)}</code>
            </button>
          </li>
        ))}
      </ul>

      <div className="border-line bg-raised hidden overflow-hidden rounded-2xl border md:block">
        <table className="w-full table-fixed border-collapse">
          <thead className="bg-surface">
            <tr>
              <th scope="col" className={`${TH} w-40`}>
                {t("date")}
              </th>
              <th scope="col" className={`${TH} w-28`}>
                {t("level")}
              </th>
              <th scope="col" className={`${TH} w-24`}>
                {t("source")}
              </th>
              <th scope="col" className={`${TH} w-28`}>
                {t("module")}
              </th>
              <th scope="col" className={TH}>
                {t("message")}
              </th>
              <th scope="col" className={`${TH} w-16`}>
                {t("status")}
              </th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-tint">
                <td className={`${TD} text-soft`}>{when(log.createdAt)}</td>
                <td className={TD}>
                  <LevelBadge level={log.level} />
                </td>
                <td className={TD}>{t(`sources.${log.source}`)}</td>
                <td className={TD}>
                  <code className="text-xs break-all">{log.context ?? "—"}</code>
                </td>
                <td className={TD}>
                  <button
                    type="button"
                    onClick={() => onOpen(log.id)}
                    className="focus-ring w-full cursor-pointer text-left break-words underline-offset-2 hover:underline"
                  >
                    {log.message}
                  </button>
                  <code className="text-soft mt-1 block text-xs break-all">{route(log)}</code>
                </td>
                <td className={TD}>{log.status ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Detail({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("Admin");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { state, reload } = useApi(() => getLog(id), id);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      // Esc y el botón de cerrar pasan por aquí.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="bg-raised text-text m-0 h-dvh max-h-none w-full max-w-none p-0 backdrop:bg-black/45 md:ml-auto md:w-[30rem] md:border-l md:border-line"
    >
      <div className="flex flex-col gap-3 p-5 md:p-7">
        <div className="flex items-center justify-between">
          <h2 id={titleId} className="font-display text-2xl">
            {t("logs.detail.title")}
          </h2>
          <button
            type="button"
            aria-label={t("logs.detail.close")}
            onClick={onClose}
            className="focus-ring -mr-2 flex size-11 cursor-pointer items-center justify-center rounded-full"
          >
            <Icon name="close" />
          </button>
        </div>
        <Loading state={state} onRetry={reload}>
          {(log) => <DetailBody log={log} />}
        </Loading>
      </div>
    </dialog>
  );
}

function DetailBody({ log }: { log: LogDetail }) {
  const t = useTranslations("Admin.logs");
  const when = useWhen();
  const none = t("detail.none");
  const rows: [string, string][] = [
    [t("date"), when(log.createdAt)],
    [t("source"), `${t(`sources.${log.source}`)} · ${log.context ?? none}`],
    [t("detail.request"), log.requestId ?? none],
    [t("detail.user"), log.userId ?? none],
    [t("detail.methodPath"), log.path ? `${log.method ?? ""} ${log.path}`.trim() : none],
    [t("status"), log.status === null ? none : String(log.status)],
    [t("detail.duration"), log.durationMs === null ? none : `${log.durationMs} ms`],
  ];
  return (
    <>
      <div>
        <LevelBadge level={log.level} />
        <p className="mt-2 font-semibold break-words">{log.message}</p>
      </div>
      <dl>
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="border-line grid grid-cols-[8rem_minmax(0,1fr)] gap-2 border-b py-1.5 text-sm"
          >
            <dt className="text-soft">{label}</dt>
            <dd>
              <code className="break-all">{value}</code>
            </dd>
          </div>
        ))}
      </dl>
      {log.stack && (
        <>
          <h3 className="eyebrow text-soft mt-2">{t("detail.stack")}</h3>
          <pre className="bg-ink text-paper overflow-x-auto rounded-xl p-3 text-xs leading-relaxed whitespace-pre-wrap">
            {log.stack}
          </pre>
        </>
      )}
      {log.meta && (
        <>
          <h3 className="eyebrow text-soft mt-2">{t("detail.meta")}</h3>
          <pre className="bg-surface overflow-x-auto rounded-xl p-3 text-xs whitespace-pre-wrap">
            {JSON.stringify(log.meta, null, 2)}
          </pre>
        </>
      )}
      <p className="text-soft text-xs">{t("detail.note")}</p>
    </>
  );
}
