import {
  AccessTokenSchema,
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
  type ErrorCode,
  ErrorResponseSchema,
  type Me,
  MeSchema,
  SESSION_HINT_COOKIE,
} from "@music/schemas";

/**
 * Sesión en el navegador. El token de acceso vive solo en la memoria de esta pestaña y se renueva
 * con la cookie HttpOnly. Cada token de refresco se usa una vez, y la API toma un segundo uso por
 * una copia robada: por eso nunca hay dos renovaciones a la vez, ni en esta pestaña ni entre varias.
 */
export type SessionState =
  | { status: "loading" }
  | { status: "visitor" }
  | { status: "user"; me: Me }
  /** No se sabe: la API no responde. No es lo mismo que no tener sesión. */
  | { status: "error" };

export class ApiError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

const LOCK_NAME = "session";
export const LOADING: SessionState = { status: "loading" };

let state: SessionState = LOADING;
let accessToken: string | null = null;
let refreshing: Promise<void> | null = null;
let started = false;
const listeners = new Set<() => void>();

function setState(next: SessionState): void {
  state = next;
  for (const listener of listeners) listener();
}

export function getSession(): SessionState {
  return state;
}

/** La primera vez que alguien pregunta por la sesión, se carga. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!started) {
    started = true;
    void loadSession();
  }
  return () => listeners.delete(listener);
}

function hasSessionHint(): boolean {
  return document.cookie.split("; ").includes(`${SESSION_HINT_COOKIE}=1`);
}

async function toApiError(response: Response): Promise<ApiError> {
  const body = ErrorResponseSchema.safeParse(await response.json().catch(() => null));
  return new ApiError(body.success ? body.data.code : "INTERNAL_ERROR");
}

/** Petición a /api/auth, de una en una entre todas las pestañas. */
async function authRequest(action: "refresh" | "logout"): Promise<Response> {
  const run = () =>
    fetch(`/api/auth/${action}`, {
      method: "POST",
      headers: { [CSRF_HEADER]: CSRF_HEADER_VALUE },
      // Termina aunque se cambie de página a mitad: si no, se perdería la cookie nueva.
      keepalive: true,
    });
  return "locks" in navigator ? navigator.locks.request(LOCK_NAME, run) : run();
}

async function refresh(): Promise<void> {
  const response = await authRequest("refresh");
  if (response.status === 401) {
    forgetSession();
    throw new ApiError("UNAUTHORIZED");
  }
  if (!response.ok) throw await toApiError(response);
  accessToken = AccessTokenSchema.parse(await response.json()).accessToken;
}

function refreshOnce(): Promise<void> {
  refreshing ??= refresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** `fetch` a la API con la sesión. Lanza `ApiError` si la respuesta no es correcta. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = () => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    if (init.body) headers.set("Content-Type", "application/json");
    return fetch(path, { ...init, headers });
  };
  if (accessToken === null) await refreshOnce();
  const usedToken = accessToken;
  let response = await send();
  if (response.status === 401) {
    // Otra petición puede haberlo renovado ya.
    if (accessToken === usedToken || accessToken === null) await refreshOnce();
    response = await send();
  }
  if (!response.ok) throw await toApiError(response);
  return response;
}

export async function loadSession(): Promise<void> {
  if (!hasSessionHint()) {
    forgetSession();
    return;
  }
  setState(LOADING);
  try {
    setMe(MeSchema.parse(await (await apiFetch("/api/users/me")).json()));
  } catch (error) {
    if (error instanceof ApiError && error.code === "UNAUTHORIZED") forgetSession();
    else setState({ status: "error" });
  }
}

export function setMe(me: Me): void {
  setState({ status: "user", me });
}

/** Ya no hay sesión: ha caducado, se ha cerrado o se ha borrado la cuenta. */
export function forgetSession(): void {
  accessToken = null;
  setState({ status: "visitor" });
}

export async function signOut(): Promise<void> {
  const response = await authRequest("logout");
  if (!response.ok) throw await toApiError(response);
  forgetSession();
}
