import { randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import type { Prisma, User } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { generateRefreshToken, hashToken, isRefreshToken } from "./tokens.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Sin usar la app. Cada renovación vuelve a empezar el plazo. */
const IDLE_MS = 30 * DAY_MS;
/** Desde que se entró con Google, aunque se use a diario. */
const MAX_AGE_MS = 90 * DAY_MS;
const MAX_USER_AGENT = 512;
/**
 * Un token cambiado hace menos de esto aún renueva (ADR 0008): al cambiar de página con la
 * renovación a medias, el navegador pierde la respuesta y se queda con el anterior.
 */
const REUSE_GRACE_MS = 30 * 1000;

export interface IssuedSession {
  userId: string;
  sessionId: string;
  /** En claro, solo para la cookie. */
  refreshToken: string;
  expiresAt: Date;
}

/**
 * Sesiones con token de refresco de un solo uso. Al renovar, el token se cambia por otro de la
 * misma familia. Si alguien presenta uno ya usado puede ser una copia robada: se cierra la familia,
 * salvo en los 30 segundos de margen tras cambiarlo.
 */
@Injectable()
export class SessionsService {
  readonly #logger = new Logger(SessionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Abre una sesión al entrar con Google. */
  async start(userId: string, userAgent?: string): Promise<IssuedSession> {
    const now = new Date();
    // Las que pasaron de su límite ya no sirven ni para detectar copias: no se conservan.
    await this.prisma.session.deleteMany({ where: { userId, familyExpiresAt: { lte: now } } });
    const familyExpiresAt = new Date(now.getTime() + MAX_AGE_MS);
    return this.#issue(this.prisma, now, {
      userId,
      familyId: randomUUID(),
      familyExpiresAt,
      userAgent: userAgent ?? null,
    });
  }

  /** Cambia un token válido por otro. null si no sirve. */
  async rotate(token: unknown, userAgent?: string): Promise<IssuedSession | null> {
    if (!isRefreshToken(token)) return null;
    const refreshTokenHash = hashToken(token);
    const found = await this.prisma.session.findUnique({
      where: { refreshTokenHash },
      select: { familyId: true },
    });
    if (found === null) return null;

    return this.prisma.$transaction(async (tx) => {
      await this.#lockFamily(tx, found.familyId);
      const session = await tx.session.findUnique({ where: { refreshTokenHash } });
      if (session === null) return null; // la cuenta se acaba de borrar
      const now = new Date();
      if (session.revokedAt !== null) {
        if (await this.#withinGrace(tx, session, now)) {
          return this.#issue(tx, now, { ...session, userAgent: userAgent ?? session.userAgent });
        }
        const { count } = await this.#revoke(tx, session.familyId, now);
        if (count > 0) {
          this.#logger.warn(
            { event: "REFRESH_TOKEN_REUSED", userId: session.userId },
            "Reutilización de un token de refresco",
          );
        }
        return null;
      }
      if (session.expiresAt <= now || session.familyExpiresAt <= now) return null;

      await tx.session.update({
        where: { id: session.id },
        data: { revokedAt: now, rotatedAt: now, lastUsedAt: now },
      });
      // Los que dio el margen y no se usaron dejan de valer: presentarlos cerrará la sesión.
      await tx.session.updateMany({
        where: { familyId: session.familyId, revokedAt: null, id: { not: session.id } },
        data: { revokedAt: now },
      });
      return this.#issue(tx, now, { ...session, userAgent: userAgent ?? session.userAgent });
    });
  }

  /** Cierra la sesión del token. Devuelve de quién era, si era de alguien. */
  async end(token: unknown): Promise<string | null> {
    if (!isRefreshToken(token)) return null;
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: hashToken(token) },
      select: { familyId: true, userId: true },
    });
    if (session === null) return null;
    await this.prisma.$transaction(async (tx) => {
      await this.#lockFamily(tx, session.familyId);
      await this.#revoke(tx, session.familyId, new Date());
    });
    return session.userId;
  }

  /** El usuario de una sesión que sigue abierta, o null. */
  async findActiveUser(sessionId: string, userId: string): Promise<User | null> {
    const now = new Date();
    const session = await this.prisma.session.findFirst({
      where: {
        familyId: sessionId,
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
        familyExpiresAt: { gt: now },
      },
      include: { user: true },
    });
    return session?.user ?? null;
  }

  async #issue(
    db: Prisma.TransactionClient,
    now: Date,
    from: { userId: string; familyId: string; familyExpiresAt: Date; userAgent: string | null },
  ): Promise<IssuedSession> {
    const refreshToken = generateRefreshToken();
    const expiresAt = new Date(Math.min(now.getTime() + IDLE_MS, from.familyExpiresAt.getTime()));
    await db.session.create({
      data: {
        userId: from.userId,
        familyId: from.familyId,
        familyExpiresAt: from.familyExpiresAt,
        userAgent: from.userAgent?.slice(0, MAX_USER_AGENT) ?? null,
        refreshTokenHash: hashToken(refreshToken),
        expiresAt,
        createdAt: now,
        lastUsedAt: now,
      },
    });
    return { userId: from.userId, sessionId: from.familyId, refreshToken, expiresAt };
  }

  /**
   * Si el token se cambió hace menos de 30 segundos y la sesión sigue abierta, se da otro sin
   * cerrarla. Uno anulado al cerrar la sesión no tiene `rotatedAt`, así que nunca entra aquí.
   */
  async #withinGrace(
    tx: Prisma.TransactionClient,
    session: { familyId: string; rotatedAt: Date | null },
    now: Date,
  ): Promise<boolean> {
    if (session.rotatedAt === null) return false;
    if (now.getTime() - session.rotatedAt.getTime() >= REUSE_GRACE_MS) return false;
    const open = await tx.session.count({
      where: {
        familyId: session.familyId,
        revokedAt: null,
        expiresAt: { gt: now },
        familyExpiresAt: { gt: now },
      },
    });
    return open > 0;
  }

  /** Renovar y cerrar la misma sesión van de uno en uno: si no, cerrar podría dejar vivo el token nuevo. */
  async #lockFamily(tx: Prisma.TransactionClient, familyId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${familyId}, 0))`;
  }

  #revoke(tx: Prisma.TransactionClient, familyId: string, now: Date) {
    return tx.session.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}
