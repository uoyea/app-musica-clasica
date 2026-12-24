import {
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiExcludeEndpoint, ApiHeader, ApiQuery, ApiTags } from "@nestjs/swagger";
import {
  type AccessToken,
  CSRF_HEADER,
  LOCALES,
  LOCALE_COOKIE,
  type Locale,
  LocaleSchema,
  type PageName,
  pagePath,
} from "@music/schemas";
import type { Request, Response } from "../common/http.js";
import { unauthorized } from "../common/app-exception.js";
import type { Env } from "../config/env.js";
import { AccessTokenService } from "./access-token.service.js";
import { AuthThrottlerGuard } from "./auth-throttler.guard.js";
import { Public } from "./auth.decorators.js";
import { AuthService } from "./auth.service.js";
import { SessionCookies } from "./cookies.js";
import { CsrfGuard } from "./csrf.guard.js";
import type { GoogleResult } from "./google-profile.js";
import { GoogleAuthGuard } from "./google.strategy.js";
import { readReturnTo } from "./oauth-state.store.js";
import { SessionsService } from "./sessions.service.js";

/** El idioma elegido en la app y, si no hay, el del navegador. */
function preferredLocale(request: Request): Locale {
  const chosen = LocaleSchema.safeParse(
    (request.cookies as Record<string, unknown>)[LOCALE_COOKIE],
  );
  if (chosen.success) return chosen.data;
  const accepted = LocaleSchema.safeParse(request.acceptsLanguages([...LOCALES]));
  return accepted.success ? accepted.data : LOCALES[0];
}

// Públicos: se usan justo cuando no hay token de acceso. Los dos primeros solo llevan a Google y
// vuelven; los otros dos exigen la cookie de la sesión y la cabecera contra CSRF.
@Public()
@UseGuards(AuthThrottlerGuard)
@ApiTags("auth")
@Controller("auth")
export class AuthController {
  readonly #webOrigin: string;

  constructor(
    config: ConfigService<Env, true>,
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly tokens: AccessTokenService,
    private readonly cookies: SessionCookies,
  ) {
    this.#webOrigin = new URL(config.get("GOOGLE_CALLBACK_URL", { infer: true })).origin;
  }

  @Get("google")
  @UseGuards(GoogleAuthGuard)
  @ApiQuery({ name: "returnTo", required: false, description: "Ruta de la web a la que volver" })
  startGoogle(): void {
    // El guard ya ha redirigido a Google.
  }

  @Get("google/callback")
  @UseGuards(GoogleAuthGuard)
  @ApiExcludeEndpoint()
  async googleCallback(
    @Req() request: Request,
    @Res() response: Response,
    @Headers("user-agent") userAgent?: string,
  ): Promise<void> {
    const result = request.user as GoogleResult;
    const returnTo = readReturnTo(request);
    if (!result.ok) {
      const locale = returnTo === null ? preferredLocale(request) : returnTo.split(/[/?#]/)[1];
      this.#redirect(response, "signIn", locale as Locale, { error: result.error, returnTo });
      return;
    }

    const { user, session } = await this.auth.signIn(
      result.profile,
      preferredLocale(request),
      userAgent,
    );
    this.cookies.set(response, session);
    const locale = LocaleSchema.parse(user.locale);
    if (user.legalAcceptedAt === null) {
      this.#redirect(response, "onboarding", locale, { returnTo });
    } else {
      response.redirect(this.#webOrigin + (returnTo ?? `/${locale}`));
    }
  }

  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @Header("Cache-Control", "no-store")
  @ApiHeader({ name: CSRF_HEADER, required: true })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Headers("user-agent") userAgent?: string,
  ): Promise<AccessToken> {
    const session = await this.sessions.rotate(this.cookies.read(request), userAgent);
    if (session === null) {
      this.cookies.clear(response);
      throw unauthorized();
    }
    this.cookies.set(response, session);
    return this.tokens.issue(session.userId, session.sessionId);
  }

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @ApiHeader({ name: CSRF_HEADER, required: true })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.signOut(this.cookies.read(request));
    this.cookies.clear(response);
  }

  #redirect(
    response: Response,
    page: PageName,
    locale: Locale,
    params: Record<string, string | null>,
  ): void {
    const url = new URL(pagePath(page, locale), this.#webOrigin);
    for (const [name, value] of Object.entries(params)) {
      if (value !== null) url.searchParams.set(name, value);
    }
    response.redirect(url.href);
  }
}
