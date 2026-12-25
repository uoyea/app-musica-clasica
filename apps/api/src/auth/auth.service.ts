import { Injectable, Logger } from "@nestjs/common";
import type { Locale } from "@music/schemas";
import { Prisma, type User } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { GoogleProfile } from "./google-profile.js";
import { type IssuedSession, SessionsService } from "./sessions.service.js";

@Injectable()
export class AuthService {
  readonly #logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
  ) {}

  /** Crea la cuenta si es la primera vez y abre la sesión. `locale` solo cuenta al crearla. */
  async signIn(
    profile: GoogleProfile,
    locale: Locale,
    userAgent?: string,
  ): Promise<{ user: User; session: IssuedSession }> {
    const user = await this.#findOrCreate(profile, locale);
    const session = await this.sessions.start(user.id, userAgent);
    this.#logger.log({ event: "SIGN_IN", userId: user.id }, "Entrada");
    return { user, session };
  }

  async signOut(refreshToken: unknown): Promise<void> {
    const userId = await this.sessions.end(refreshToken);
    if (userId !== null) this.#logger.log({ event: "SIGN_OUT", userId }, "Salida");
  }

  /** La cuenta se reconoce por el identificador de Google: el correo puede cambiar. */
  async #findOrCreate(profile: GoogleProfile, locale: Locale): Promise<User> {
    const { subject: googleSubject, email, displayName, avatarUrl } = profile;
    const lastLoginAt = new Date();
    const update = () =>
      this.prisma.user.update({
        where: { googleSubject },
        data: { email, avatarUrl, lastLoginAt },
      });

    if ((await this.prisma.user.count({ where: { googleSubject } })) > 0) return update();
    try {
      return await this.prisma.user.create({
        data: { googleSubject, email, displayName, avatarUrl, locale, lastLoginAt },
      });
    } catch (error) {
      // Dos primeros accesos a la vez: el otro ya la ha creado.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return update();
      }
      throw error;
    }
  }
}
