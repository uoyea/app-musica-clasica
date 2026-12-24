import { randomBytes, timingSafeEqual } from "node:crypto";
import { toSafeReturnPath } from "@music/schemas";
import type { CookieOptions, Request, Response } from "../common/http.js";
import { z } from "zod";

const STATE_COOKIE = "oauth_state";
const STATE_MS = 10 * 60 * 1000;

const StateSchema = z.object({
  state: z.string(),
  /** Verificador PKCE. */
  verifier: z.string(),
  returnTo: z.string().nullable(),
});

type StoreCallback = (error: Error | null, state?: string) => void;
type VerifyCallback = (error: Error | null, verifier: string | false, info?: object) => void;

function isSame(a: string, b: string): boolean {
  const [first, second] = [Buffer.from(a), Buffer.from(b)];
  return first.length === second.length && timingSafeEqual(first, second);
}

function readState(request: Request) {
  const raw: unknown = (request.signedCookies as Record<string, unknown>)[STATE_COOKIE];
  try {
    return typeof raw === "string" ? StateSchema.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** Página en la que estaba antes de ir a Google. */
export function readReturnTo(request: Request): string | null {
  return toSafeReturnPath(readState(request)?.returnTo);
}

/**
 * Guarda el `state`, el verificador PKCE y la página de vuelta en una cookie firmada de 10 minutos,
 * sin sesiones en el servidor. El `state` evita que alguien complete su acceso en el navegador de
 * otra persona.
 */
export class OAuthStateStore {
  readonly #options: CookieOptions;

  constructor(secure: boolean) {
    this.#options = {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/api/auth/google",
      signed: true,
    };
  }

  /** passport-oauth2 llama a esta firma de cinco argumentos cuando se usa PKCE. */
  store(request: Request, verifier: string, _state: unknown, _meta: unknown, done: StoreCallback) {
    const state = randomBytes(24).toString("base64url");
    const returnTo = toSafeReturnPath(request.query.returnTo);
    this.#response(request).cookie(STATE_COOKIE, JSON.stringify({ state, verifier, returnTo }), {
      ...this.#options,
      maxAge: STATE_MS,
    });
    done(null, state);
  }

  verify(request: Request, state: unknown, done: VerifyCallback) {
    // Un solo uso, valga o no.
    this.#response(request).clearCookie(STATE_COOKIE, this.#options);
    const stored = readState(request);
    if (stored === null || typeof state !== "string" || !isSame(stored.state, state)) {
      done(null, false, { message: "El state no coincide" });
      return;
    }
    done(null, stored.verifier);
  }

  #response(request: Request): Response {
    if (request.res === undefined) throw new Error("Falta la respuesta de la petición");
    return request.res;
  }
}
