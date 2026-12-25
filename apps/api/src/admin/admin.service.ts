import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import {
  type AdminStats,
  type AdminUser,
  type AdminUserList,
  type AdminUsersQuery,
  PAGE_SIZE,
  type RoleChangeList,
  type RoleChangesQuery,
} from "@music/schemas";
import { RolesService } from "../auth/roles.service.js";
import { AppException } from "../common/app-exception.js";
import { Prisma, type Role } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  role: Role;
  created_at: Date;
  legal_accepted_at: Date | null;
  last_used_at: Date | null;
}

/** En `ILIKE`, `%`, `_` y `\` se buscan tal cual. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

/** Panel del SuperAdmin (F-18). Solo recuentos: nunca el diario, las notas ni las valoraciones. */
@Injectable()
export class AdminService {
  readonly #logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RolesService,
  ) {}

  async stats(now = new Date()): Promise<AdminStats> {
    const since = (ms: number) => new Date(now.getTime() - ms);
    const [total, pendingOnboarding, newThisWeek, activeLast30Days, admins, recentErrors] =
      await Promise.all([
        this.prisma.user.count(),
        this.prisma.user.count({ where: { legalAcceptedAt: null } }),
        this.prisma.user.count({ where: { createdAt: { gte: since(7 * DAY_MS) } } }),
        this.prisma.user.count({
          where: { sessions: { some: { lastUsedAt: { gte: since(30 * DAY_MS) } } } },
        }),
        this.prisma.user.count({
          where: { role: "ADMIN", email: { not: this.roles.superadminEmail } },
        }),
        this.prisma.appLog.count({
          where: { level: "ERROR", createdAt: { gte: since(24 * HOUR_MS) } },
        }),
      ]);
    return {
      users: { total, pendingOnboarding },
      newThisWeek,
      activeLast30Days,
      admins,
      recentErrors,
      // Las fichas llegan con F-22 y F-03, que conectan estas cifras.
      works: null,
    };
  }

  async listUsers({ q, role, page }: AdminUsersQuery): Promise<AdminUserList> {
    const conditions: Prisma.Sql[] = [];
    if (q !== undefined && q !== "") {
      const pattern = `%${escapeLike(q)}%`;
      conditions.push(
        Prisma.sql`(unaccent(u.display_name) ILIKE unaccent(${pattern}) OR u.email ILIKE ${pattern})`,
      );
    }
    if (role !== undefined) {
      // El SuperAdmin se guarda como Oyente, pero no lo es: no sale en ningún filtro de rol.
      conditions.push(
        Prisma.sql`u.role = ${role}::"Role" AND u.email <> ${this.roles.superadminEmail}`,
      );
    }
    const where =
      conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;

    const [rows, [count]] = await Promise.all([
      this.#selectUsers(where, page),
      this.prisma.$queryRaw<[{ total: bigint }]>`SELECT count(*) AS total FROM users u ${where}`,
    ]);
    return {
      items: rows.map((row) => this.#toAdminUser(row)),
      page,
      pageSize: PAGE_SIZE,
      total: Number(count?.total ?? 0),
    };
  }

  /**
   * Asigna `LISTENER` o `ADMIN`. El cambio y su línea en el historial van en la misma transacción:
   * no puede quedar uno sin el otro. Asignar el rol que ya tiene no hace nada.
   */
  async updateRole(changedById: string, userId: string, role: Role): Promise<AdminUser> {
    const change = await this.prisma.$transaction(async (tx) => {
      // Bloquea la fila: dos cambios a la vez no dejan dos líneas para un solo cambio.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (user === null) throw new AppException("USER_NOT_FOUND", HttpStatus.NOT_FOUND);
      if (this.roles.effectiveRole(user) === "SUPERADMIN") {
        throw new AppException("SUPERADMIN_ROLE_FIXED", HttpStatus.CONFLICT);
      }
      if (user.role === role) return null;
      if (role === "ADMIN" && user.legalAcceptedAt === null) {
        throw new AppException("USER_NOT_ONBOARDED", HttpStatus.CONFLICT);
      }
      await tx.user.update({ where: { id: userId }, data: { role } });
      await tx.roleChange.create({
        data: { userId, changedById, fromRole: user.role, toRole: role },
      });
      return { fromRole: user.role, toRole: role };
    });

    if (change !== null) {
      this.#logger.log(
        { event: "ROLE_CHANGED", userId: changedById, targetUserId: userId, ...change },
        "Cambio de rol",
      );
    }
    const [row] = await this.#selectUsers(Prisma.sql`WHERE u.id = ${userId}::uuid`, 1);
    if (row === undefined) throw new AppException("USER_NOT_FOUND", HttpStatus.NOT_FOUND);
    return this.#toAdminUser(row);
  }

  async roleChanges({ page }: RoleChangesQuery): Promise<RoleChangeList> {
    const person = { select: { id: true, displayName: true, avatarUrl: true } };
    const [rows, total] = await Promise.all([
      this.prisma.roleChange.findMany({
        include: { user: person, changedBy: person },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.roleChange.count(),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        user: row.user,
        changedBy: row.changedBy,
        fromRole: row.fromRole,
        toRole: row.toRole,
      })),
      page,
      pageSize: PAGE_SIZE,
      total,
    };
  }

  /** Lo más reciente arriba. El último uso es la última renovación de cualquiera de sus sesiones. */
  #selectUsers(where: Prisma.Sql, page: number): Promise<UserRow[]> {
    return this.prisma.$queryRaw<UserRow[]>`
      SELECT u.id, u.email, u.display_name, u.avatar_url, u.role, u.created_at, u.legal_accepted_at,
        (SELECT max(s.last_used_at) FROM sessions s WHERE s.user_id = u.id) AS last_used_at
      FROM users u
      ${where}
      ORDER BY u.created_at DESC, u.id DESC
      LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`;
  }

  #toAdminUser(row: UserRow): AdminUser {
    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      role: this.roles.effectiveRole(row),
      createdAt: row.created_at.toISOString(),
      lastUsedAt: row.last_used_at?.toISOString() ?? null,
      onboardingPending: row.legal_accepted_at === null,
    };
  }
}
