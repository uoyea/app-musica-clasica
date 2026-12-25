import {
  DEFAULT_LOG_RANGE,
  LOG_LEVELS,
  LOG_RANGES,
  LOG_RETENTION_DAYS,
  LOG_SOURCES,
  type LogLevel,
  type LogRange,
  type LogSource,
  MAX_PAGE,
  MAX_USER_SEARCH_LENGTH,
  STORED_ROLES,
} from "@music/schemas";

/**
 * Los filtros del panel van en la dirección de la página, para volver atrás sin perderlos (F-18).
 * Lo que llegue mal escrito se ignora: la API valida de verdad.
 */
type Params = Pick<URLSearchParams, "get">;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const oneOf = <T extends string>(values: readonly T[], value: string | null): T | undefined =>
  values.find((candidate) => candidate === value);

export function pageOf(params: Params, name = "page"): number {
  const page = Number(params.get(name));
  return Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1;
}

export interface UserFilters {
  q: string;
  role?: (typeof STORED_ROLES)[number];
  page: number;
}

export function parseUserFilters(params: Params): UserFilters {
  return {
    q: (params.get("q") ?? "").slice(0, MAX_USER_SEARCH_LENGTH),
    role: oneOf(STORED_ROLES, params.get("role")),
    page: pageOf(params),
  };
}

export type RangeChoice = LogRange | "custom";
export const RANGE_CHOICES: readonly RangeChoice[] = [...LOG_RANGES, "custom"];

export interface LogFilters {
  level?: LogLevel;
  source?: LogSource;
  range: RangeChoice;
  /** Solo con «Personalizado»: días `AAAA-MM-DD` en la hora del navegador. */
  from?: string;
  to?: string;
  requestId?: string;
  page: number;
}

export function parseLogFilters(params: Params): LogFilters {
  const range = oneOf(RANGE_CHOICES, params.get("range")) ?? DEFAULT_LOG_RANGE;
  const day = (name: string) => {
    const value = params.get(name);
    return value !== null && DATE.test(value) && !Number.isNaN(Date.parse(value))
      ? value
      : undefined;
  };
  const requestId = params.get("requestId")?.trim();
  return {
    level: oneOf(LOG_LEVELS, params.get("level")),
    source: oneOf(LOG_SOURCES, params.get("source")),
    range,
    from: range === "custom" ? day("from") : undefined,
    to: range === "custom" ? day("to") : undefined,
    requestId: requestId && UUID.test(requestId) ? requestId : undefined,
    page: pageOf(params),
  };
}

const PRESET_MS: Record<LogRange, number> = {
  "24h": 24 * HOUR_MS,
  "7d": 7 * DAY_MS,
  "30d": 30 * DAY_MS,
  all: LOG_RETENTION_DAYS * DAY_MS,
};

/** Un día del calendario, al empezar o al terminar, en la hora del navegador. */
function localDay(day: string, end: boolean): Date {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return end ? new Date(year, month - 1, date, 23, 59, 59, 999) : new Date(year, month - 1, date);
}

/**
 * El rango que se pide a la API. «Personalizado» sin alguna de sus fechas usa el inicio de lo que
 * se guarda o el momento actual; si están al revés, se ordenan.
 */
export function logDateRange(filters: LogFilters, now: Date): { from: string; to: string } {
  if (filters.range !== "custom") {
    const from = new Date(now.getTime() - PRESET_MS[filters.range]);
    return { from: from.toISOString(), to: now.toISOString() };
  }
  // Los días AAAA-MM-DD se ordenan bien como texto.
  const [first, last] =
    filters.from && filters.to && filters.from > filters.to
      ? [filters.to, filters.from]
      : [filters.from, filters.to];
  let from = first ? localDay(first, false) : new Date(now.getTime() - PRESET_MS.all);
  let to = last ? localDay(last, true) : now;
  if (from > to) [from, to] = [to, from];
  return { from: from.toISOString(), to: to.toISOString() };
}

/** Los parámetros de la dirección sin los vacíos, para no ensuciarla. */
export function toSearch(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") params.set(name, String(value));
  }
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}
