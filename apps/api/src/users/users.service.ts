import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import {
  type AccountExport,
  LEGAL_VERSION,
  LocaleSchema,
  type Me,
  type Onboarding,
  type UpdateMe,
} from "@music/schemas";
import { RolesService } from "../auth/roles.service.js";
import { AppException } from "../common/app-exception.js";
import type { Session } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { workTitle } from "../search/search.service.js";

/** La cuenta de quien hace la petición. `userId` siempre es el de su sesión. */
@Injectable()
export class UsersService {
  readonly #logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RolesService,
  ) {}

  async getMe(userId: string): Promise<Me> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return {
      email: user.email,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      role: this.roles.effectiveRole(user),
      locale: LocaleSchema.parse(user.locale),
      level: user.level,
      onboardingPending: user.legalAcceptedAt === null,
    };
  }

  async completeOnboarding(userId: string, { locale, level }: Onboarding): Promise<Me> {
    // La condición va en la consulta: dos envíos a la vez no la completan dos veces.
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, legalAcceptedAt: null },
      data: { locale, level, legalAcceptedAt: new Date(), legalVersion: LEGAL_VERSION },
    });
    if (count === 0) throw new AppException("ALREADY_ONBOARDED", HttpStatus.CONFLICT);
    return this.getMe(userId);
  }

  async updateMe(userId: string, { locale, level }: UpdateMe): Promise<Me> {
    await this.prisma.user.update({ where: { id: userId }, data: { locale, level } });
    return this.getMe(userId);
  }

  /** Cada funcionalidad que guarde datos personales los añade aquí. */
  async exportData(userId: string): Promise<AccountExport> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        sessions: { orderBy: { createdAt: "asc" } },
        sheetRequests: { include: { item: true }, orderBy: { createdAt: "asc" } },
        notices: { include: { work: true }, orderBy: { createdAt: "asc" } },
      },
    });
    const locale = LocaleSchema.parse(user.locale);
    const requested = await this.prisma.work.findMany({
      where: { id: { in: user.sheetRequests.map((request) => request.item.subjectId) } },
    });
    const works = new Map(requested.map((work) => [work.id, work]));
    return {
      exportedAt: new Date().toISOString(),
      account: {
        id: user.id,
        googleSubject: user.googleSubject,
        email: user.email,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        locale,
        level: user.level,
        legalAcceptedAt: user.legalAcceptedAt?.toISOString() ?? null,
        legalVersion: user.legalVersion,
        createdAt: user.createdAt.toISOString(),
        lastLoginAt: user.lastLoginAt.toISOString(),
      },
      sessions: exportSessions(user.sessions),
      sheetRequests: user.sheetRequests.flatMap((request) => {
        const work = works.get(request.item.subjectId);
        return work === undefined
          ? []
          : [
              {
                workCode: work.shortCode,
                workTitle: workTitle(work, locale),
                requestedAt: request.createdAt.toISOString(),
                status: request.item.status,
              },
            ];
      }),
      notices: user.notices.map((notice) => ({
        type: notice.type,
        workCode: notice.work.shortCode,
        createdAt: notice.createdAt.toISOString(),
        readAt: notice.readAt?.toISOString() ?? null,
      })),
    };
  }

  /** Borra la cuenta y, en cascada, todo lo suyo. */
  async deleteAccount(userId: string, email: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const requested = await tx.sheetRequest.findMany({
        where: { userId },
        select: { itemId: true },
      });
      const { count } = await tx.user.deleteMany({
        where: { id: userId, email: email.toLowerCase() },
      });
      if (count === 0) throw new AppException("ACCOUNT_EMAIL_MISMATCH", HttpStatus.BAD_REQUEST);
      // Sus peticiones se borran en cascada. La ficha que ya nadie quiere sale de la cola (F-22);
      // la que se está generando sigue.
      await tx.generationItem.deleteMany({
        where: {
          id: { in: requested.map((request) => request.itemId) },
          origin: "REQUEST",
          status: { in: ["PENDING", "FAILED"] },
          requests: { none: {} },
        },
      });
    });
    this.#logger.log({ event: "ACCOUNT_DELETED", userId }, "Cuenta borrada");
  }
}

/** Cada renovación guarda una fila; para la persona, todas las de una familia son una sesión. */
function exportSessions(rows: Session[]): AccountExport["sessions"] {
  const families = Map.groupBy(rows, (row) => row.familyId);
  return [...families.values()].map((family) => {
    const first = family[0]!;
    const latest = family.at(-1)!;
    return {
      userAgent: latest.userAgent,
      signedInAt: first.createdAt.toISOString(),
      lastUsedAt: latest.lastUsedAt.toISOString(),
      expiresAt: latest.expiresAt.toISOString(),
      closedAt: latest.revokedAt?.toISOString() ?? null,
    };
  });
}
