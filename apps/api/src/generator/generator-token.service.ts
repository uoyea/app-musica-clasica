import { randomBytes } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import {
  type CreatedGeneratorToken,
  GENERATOR_TOKEN_DAYS,
  type GeneratorTokenStatus,
} from "@music/schemas";
import { RolesService } from "../auth/roles.service.js";
import { hashToken } from "../auth/tokens.js";
import { PrismaService } from "../prisma/prisma.service.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Con prefijo, para no confundirlo nunca con un token de sesión. 256 bits aleatorios. */
const PREFIX = "gen_";
const TOKEN = /^gen_[\w-]{43}$/;

/** El token del generador local (F-22). Solo se guarda su hash y nunca se escribe en los logs. */
@Injectable()
export class GeneratorTokenService {
  readonly #logger = new Logger(GeneratorTokenService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RolesService,
  ) {}

  async status(): Promise<GeneratorTokenStatus> {
    const token = await this.#active();
    return {
      active:
        token === null
          ? null
          : {
              createdAt: token.createdAt.toISOString(),
              expiresAt: token.expiresAt.toISOString(),
              lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
            },
    };
  }

  /** Crea uno y anula el anterior. Se devuelve una sola vez. */
  async create(createdById: string, now = new Date()): Promise<CreatedGeneratorToken> {
    const token = `${PREFIX}${randomBytes(32).toString("base64url")}`;
    const expiresAt = new Date(now.getTime() + GENERATOR_TOKEN_DAYS * DAY_MS);
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('generator-token'))`;
      await tx.generatorToken.updateMany({
        where: { revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.generatorToken.create({
        data: { tokenHash: hashToken(token), createdById, createdAt: now, expiresAt },
      });
    });
    this.#logger.log({ event: "GENERATOR_TOKEN_CREATED", userId: createdById }, "Token creado");
    return { token, expiresAt: expiresAt.toISOString() };
  }

  /** Efecto inmediato: la siguiente petición del generador ya no vale. */
  async revoke(userId: string): Promise<void> {
    const { count } = await this.prisma.generatorToken.updateMany({
      where: { revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count > 0) {
      this.#logger.log({ event: "GENERATOR_TOKEN_REVOKED", userId }, "Token revocado");
    }
  }

  /**
   * Si el token vale: existe, no está revocado ni caducado, y quien lo creó sigue siendo el
   * SuperAdmin. Anota cuándo se usó por última vez.
   */
  async verify(token: string, now = new Date()): Promise<boolean> {
    if (!TOKEN.test(token)) return false;
    const found = await this.prisma.generatorToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { createdBy: { select: { email: true, role: true } } },
    });
    if (found === null || found.revokedAt !== null || found.expiresAt <= now) return false;
    if (this.roles.effectiveRole(found.createdBy) !== "SUPERADMIN") return false;
    await this.prisma.generatorToken.update({
      where: { id: found.id },
      data: { lastUsedAt: now },
    });
    return true;
  }

  #active() {
    return this.prisma.generatorToken.findFirst({
      where: { revokedAt: null, expiresAt: { gt: new Date() } },
    });
  }
}
