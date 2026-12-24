import type { CookieOptions, Request, Response } from "../common/http.js";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { SESSION_HINT_COOKIE } from "@music/schemas";
import type { Env } from "../config/env.js";
import type { IssuedSession } from "./sessions.service.js";

const REFRESH_COOKIE = "refresh_token";

@Injectable()
export class SessionCookies {
  readonly #base: CookieOptions;

  constructor(config: ConfigService<Env, true>) {
    const secure = config.get("GOOGLE_CALLBACK_URL", { infer: true }).startsWith("https:");
    this.#base = { secure, sameSite: "lax" };
  }

  set(response: Response, session: IssuedSession): void {
    const maxAge = Math.max(0, session.expiresAt.getTime() - Date.now());
    response.cookie(REFRESH_COOKIE, session.refreshToken, { ...this.#refresh, maxAge });
    response.cookie(SESSION_HINT_COOKIE, "1", { ...this.#hint, maxAge });
  }

  clear(response: Response): void {
    response.clearCookie(REFRESH_COOKIE, this.#refresh);
    response.clearCookie(SESSION_HINT_COOKIE, this.#hint);
  }

  read(request: Request): unknown {
    return (request.cookies as Record<string, unknown>)[REFRESH_COOKIE];
  }

  /** JavaScript no la puede leer y solo viaja a /api/auth. */
  get #refresh(): CookieOptions {
    return { ...this.#base, httpOnly: true, path: "/api/auth" };
  }

  /** La lee la web, así que no es HttpOnly. No lleva ningún dato. */
  get #hint(): CookieOptions {
    return { ...this.#base, path: "/" };
  }
}
