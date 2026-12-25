import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthGuard, PassportStrategy } from "@nestjs/passport";
import { type Profile, Strategy } from "passport-google-oauth20";
import type { Env } from "../config/env.js";
import { type GoogleResult, parseGoogleProfile } from "./google-profile.js";
import { OAuthStateStore } from "./oauth-state.store.js";

const STRATEGY = "google";

/** El código de Google se cambia por los datos de la persona en el servidor, con `state` y PKCE. */
@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, STRATEGY) {
  constructor(config: ConfigService<Env, true>) {
    const get = <K extends keyof Env>(key: K) => config.get(key, { infer: true });
    const callbackURL = get("GOOGLE_CALLBACK_URL");
    super({
      clientID: get("GOOGLE_CLIENT_ID"),
      clientSecret: get("GOOGLE_CLIENT_SECRET"),
      callbackURL,
      scope: ["openid", "email", "profile"],
      pkce: true,
      // Los tipos de la librería no incluyen la firma con PKCE.
      store: new OAuthStateStore(callbackURL.startsWith("https:")) as never,
      ...(get("GOOGLE_AUTHORIZATION_URL") && { authorizationURL: get("GOOGLE_AUTHORIZATION_URL") }),
      ...(get("GOOGLE_TOKEN_URL") && { tokenURL: get("GOOGLE_TOKEN_URL") }),
      ...(get("GOOGLE_USERINFO_URL") && { userProfileURL: get("GOOGLE_USERINFO_URL") }),
    });
  }

  /** Los tokens de Google no se guardan: solo hacen falta para leer el perfil. */
  validate(_accessToken: string, _refreshToken: string, profile: Profile): GoogleResult {
    return parseGoogleProfile(profile._json);
  }
}

/** Un fallo o una cancelación llega al controlador como resultado, para volver a la web con un aviso. */
@Injectable()
export class GoogleAuthGuard extends AuthGuard(STRATEGY) {
  readonly #logger = new Logger(GoogleAuthGuard.name);

  override getAuthenticateOptions() {
    return { session: false, prompt: "select_account" };
  }

  override handleRequest<TUser>(error: unknown, result: unknown): TUser {
    // Solo el tipo de error: el mensaje puede llevar datos de la petición a Google.
    if (error) this.#logger.warn(`Falla el acceso con Google: ${(error as Error).name}`);
    const failed: GoogleResult = { ok: false, error: "AUTH_PROVIDER_FAILED" };
    return (error || !result ? failed : result) as TUser;
  }
}
