import { Controller, Get } from "@nestjs/common";
import {
  AdminStatsSchema,
  AdminUserListSchema,
  AdminUserSchema,
  type AdminUser,
  RoleChangeListSchema,
} from "@music/schemas";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RequireRole } from "../src/auth/auth.decorators.js";
import { LogWriterService } from "../src/logs/log-writer.service.js";
import { googleUser, openSession } from "./support/client.ts";
import { type TestApi, startTestApi } from "./support/test-api.ts";
import { TEST_SUPERADMIN_EMAIL } from "./support/test-env.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MISSING_ID = "0194b7a0-0000-7000-8000-00000000dead";

/** Aún no hay endpoints de Admin (llegan con F-17): este solo existe en los tests. */
@Controller("test-admin")
class AdminOnlyTestController {
  @Get()
  @RequireRole("ADMIN")
  adminOnly() {
    return { ok: true };
  }
}

type Session = Awaited<ReturnType<typeof openSession>>;

describe("panel del SuperAdmin (/api/admin)", () => {
  let api: TestApi;
  let superadmin: Session;
  const http = () => request(api.app.getHttpServer());
  const role = (id: string, body: unknown, auth = superadmin.auth) =>
    http()
      .put(`/api/admin/users/${id}/role`)
      .set(auth)
      .send(body as object);
  const historyOf = (userId: string) =>
    api.prisma.roleChange.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });

  beforeAll(async () => {
    api = await startTestApi([AdminOnlyTestController]);
    superadmin = await openSession(api, googleUser({ email: TEST_SUPERADMIN_EMAIL }));
  });
  afterAll(() => api?.close());

  describe("acceso", () => {
    const endpoints = [
      ["get", "/api/admin/stats"],
      ["get", "/api/admin/users"],
      ["put", `/api/admin/users/${MISSING_ID}/role`],
      ["get", "/api/admin/role-changes"],
      ["get", "/api/admin/logs"],
      ["get", `/api/admin/logs/${MISSING_ID}`],
    ] as const;
    const call = (method: "get" | "put", path: string, auth = {}) => {
      const server = http();
      return server[method](path)
        .set(auth)
        .send(method === "put" ? { role: "ADMIN" } : undefined);
    };

    it.each(endpoints)("%s %s sin sesión responde UNAUTHORIZED", async (method, path) => {
      await call(method, path).expect(401, { code: "UNAUTHORIZED" });
    });

    it.each(endpoints)(
      "%s %s responde FORBIDDEN a un Oyente y a un Admin",
      async (method, path) => {
        const listener = await openSession(api);
        const admin = await openSession(api);
        await api.prisma.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });
        await call(method, path, listener.auth).expect(403, { code: "FORBIDDEN" });
        await call(method, path, admin.auth).expect(403, { code: "FORBIDDEN" });
      },
    );

    it("un Oyente no puede nombrarse Admin a sí mismo", async () => {
      const listener = await openSession(api);
      await role(listener.id, { role: "ADMIN" }, listener.auth).expect(403);
      expect(await api.prisma.user.findUniqueOrThrow({ where: { id: listener.id } })).toMatchObject(
        { role: "LISTENER" },
      );
    });
  });

  describe("Resumen", () => {
    const stats = async () =>
      AdminStatsSchema.strict().parse(
        (await http().get("/api/admin/stats").set(superadmin.auth).expect(200)).body,
      );

    it("cuenta usuarios, altas de la semana, pendientes y Admins", async () => {
      const before = await stats();
      const old = await openSession(api);
      await openSession(api);
      await openSession(api, googleUser(), { accept: false });
      const admin = await openSession(api);
      await api.prisma.user.update({
        where: { id: old.id },
        data: { createdAt: new Date(Date.now() - 10 * DAY) },
      });
      await api.prisma.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });

      const after = await stats();
      expect(after.users.total - before.users.total).toBe(4);
      expect(after.newThisWeek - before.newThisWeek).toBe(3);
      expect(after.users.pendingOnboarding - before.users.pendingOnboarding).toBe(1);
      expect(after.admins - before.admins).toBe(1);
    });

    it("activos son quienes usaron la app en los últimos 30 días", async () => {
      const before = await stats();
      const away = await openSession(api);
      await openSession(api);
      await api.prisma.session.updateMany({
        where: { userId: away.id },
        data: { lastUsedAt: new Date(Date.now() - 31 * DAY) },
      });
      expect((await stats()).activeLast30Days - before.activeLast30Days).toBe(1);
    });

    it("cuenta solo los errores de las últimas 24 horas", async () => {
      const before = await stats();
      const now = Date.now();
      await api.prisma.appLog.createMany({
        data: [
          {
            level: "ERROR",
            source: "SERVER",
            message: "hace una hora",
            createdAt: new Date(now - HOUR),
          },
          {
            level: "ERROR",
            source: "WEB",
            message: "hace dos días",
            createdAt: new Date(now - 2 * DAY),
          },
          {
            level: "WARN",
            source: "SERVER",
            message: "aviso reciente",
            createdAt: new Date(now - HOUR),
          },
        ],
      });
      expect((await stats()).recentErrors - before.recentErrors).toBe(1);
    });

    it("mientras no existan las fichas, no da cifras de fichas", async () => {
      expect((await stats()).works).toBeNull();
    });

    it("no se guarda en ninguna caché", async () => {
      const response = await http().get("/api/admin/stats").set(superadmin.auth).expect(200);
      expect(response.headers["cache-control"]).toBe("no-store");
    });
  });

  describe("lista de usuarios", () => {
    const list = async (query: Record<string, string> = {}) =>
      AdminUserListSchema.parse(
        (await http().get("/api/admin/users").query(query).set(superadmin.auth).expect(200)).body,
      );
    const find = (items: AdminUser[], id: string) => items.find((user) => user.id === id);

    it("da los datos de cada usuario, con los más recientes arriba", async () => {
      const first = await openSession(api);
      const second = await openSession(api, googleUser(), { accept: false });
      const { items, pageSize } = await list();
      expect(pageSize).toBe(50);
      for (const item of items) AdminUserSchema.strict().parse(item);
      const ids = items.map((user) => user.id);
      expect(ids.indexOf(second.id)).toBeLessThan(ids.indexOf(first.id));
      expect(find(items, first.id)).toMatchObject({
        email: first.user.email,
        displayName: first.user.name,
        role: "LISTENER",
        onboardingPending: false,
      });
      expect(find(items, second.id)).toMatchObject({ onboardingPending: true });
      expect(find(items, first.id)?.lastUsedAt).not.toBeNull();
    });

    it("el SuperAdmin sale con su rol efectivo", async () => {
      const { items } = await list({ q: TEST_SUPERADMIN_EMAIL });
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ id: superadmin.id, role: "SUPERADMIN" });
    });

    it("busca por nombre sin distinguir mayúsculas ni acentos", async () => {
      const jose = await openSession(api, googleUser({ name: "José Núñez Llorens" }));
      for (const q of ["jose", "JOSÉ", "nunez", "llor"]) {
        expect(find((await list({ q })).items, jose.id), q).toBeDefined();
      }
      expect(find((await list({ q: "josefa" })).items, jose.id)).toBeUndefined();
    });

    it("busca por correo", async () => {
      const person = await openSession(
        api,
        googleUser({ email: "maria.ferrer.busca@example.test" }),
      );
      const { items } = await list({ q: "FERRER.BUSCA" });
      expect(items.map((user) => user.id)).toEqual([person.id]);
    });

    it("los caracteres comodín de la búsqueda se buscan tal cual", async () => {
      await openSession(api, googleUser({ name: "Sin comodines" }));
      expect((await list({ q: "%" })).items).toEqual([]);
      expect((await list({ q: "_" })).items).toEqual([]);
    });

    it("filtra por rol, y el SuperAdmin no sale como Oyente", async () => {
      const admin = await openSession(api);
      await api.prisma.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });
      const admins = (await list({ role: "ADMIN" })).items;
      expect(admins.every((user) => user.role === "ADMIN")).toBe(true);
      expect(find(admins, admin.id)).toBeDefined();
      const listeners = (await list({ role: "LISTENER" })).items;
      expect(listeners.every((user) => user.role === "LISTENER")).toBe(true);
      expect(find(listeners, superadmin.id)).toBeUndefined();
    });

    it("pagina de 50 en 50", async () => {
      const prefix = `paginado-${Date.now()}`;
      await api.prisma.user.createMany({
        data: Array.from({ length: 51 }, (_, n) => ({
          googleSubject: `${prefix}-${n}`,
          email: `${prefix}-${n}@example.test`,
          displayName: `${prefix} ${n}`,
          locale: "es",
          lastLoginAt: new Date(),
        })),
      });
      const first = await list({ q: prefix });
      const second = await list({ q: prefix, page: "2" });
      expect(first).toMatchObject({ page: 1, total: 51 });
      expect(first.items).toHaveLength(50);
      expect(second).toMatchObject({ page: 2, total: 51 });
      expect(second.items).toHaveLength(1);
    });

    it.each([
      { q: "a".repeat(101) },
      { role: "SUPERADMIN" },
      { page: "0" },
      { email: "a@example.test" },
    ])("rechaza %j", async (query) => {
      await http()
        .get("/api/admin/users")
        .query(query)
        .set(superadmin.auth)
        .expect(400, { code: "VALIDATION_ERROR" });
    });
  });

  describe("cambiar el rol", () => {
    it("nombra Admin a un Oyente, lo guarda en el historial y lo deja en los logs", async () => {
      const person = await openSession(api);
      const response = await role(person.id, { role: "ADMIN" }).expect(200);
      expect(AdminUserSchema.strict().parse(response.body)).toMatchObject({
        id: person.id,
        role: "ADMIN",
      });
      expect(await historyOf(person.id)).toMatchObject([
        { changedById: superadmin.id, fromRole: "LISTENER", toRole: "ADMIN" },
      ]);

      await api.app.get(LogWriterService).flush();
      const log = await api.prisma.appLog.findFirst({
        where: { meta: { path: ["event"], equals: "ROLE_CHANGED" }, userId: superadmin.id },
        orderBy: { createdAt: "desc" },
      });
      expect(log).toMatchObject({ level: "INFO", source: "SERVER" });
      expect(log?.meta).toMatchObject({
        targetUserId: person.id,
        fromRole: "LISTENER",
        toRole: "ADMIN",
      });
    });

    it("le quita el rol a un Admin y su siguiente petición de Admin recibe FORBIDDEN", async () => {
      const person = await openSession(api);
      await role(person.id, { role: "ADMIN" }).expect(200);
      await http().get("/api/test-admin").set(person.auth).expect(200);

      await role(person.id, { role: "LISTENER" }).expect(200);
      await http().get("/api/test-admin").set(person.auth).expect(403, { code: "FORBIDDEN" });
      expect((await historyOf(person.id)).map((line) => line.toRole)).toEqual([
        "ADMIN",
        "LISTENER",
      ]);
    });

    it("asignar el rol que ya tiene no cambia nada ni deja rastro", async () => {
      const person = await openSession(api);
      await role(person.id, { role: "LISTENER" }).expect(200);
      await role(person.id, { role: "ADMIN" }).expect(200);
      await role(person.id, { role: "ADMIN" }).expect(200);
      expect(await historyOf(person.id)).toHaveLength(1);
    });

    it("no nombra a una cuenta pendiente de aceptar los textos", async () => {
      const person = await openSession(api, googleUser(), { accept: false });
      await role(person.id, { role: "ADMIN" }).expect(409, { code: "USER_NOT_ONBOARDED" });
      expect(await api.prisma.user.findUniqueOrThrow({ where: { id: person.id } })).toMatchObject({
        role: "LISTENER",
      });
      expect(await historyOf(person.id)).toEqual([]);
    });

    it.each(["ADMIN", "LISTENER"])("no cambia el rol del SuperAdmin a %s", async (to) => {
      await role(superadmin.id, { role: to }).expect(409, { code: "SUPERADMIN_ROLE_FIXED" });
      expect(await historyOf(superadmin.id)).toEqual([]);
    });

    it("responde USER_NOT_FOUND si no existe", async () => {
      await role(MISSING_ID, { role: "ADMIN" }).expect(404, { code: "USER_NOT_FOUND" });
    });

    it.each([
      ["un rol SUPERADMIN", { role: "SUPERADMIN" }],
      ["un rol desconocido", { role: "OWNER" }],
      ["un campo desconocido", { role: "ADMIN", userId: MISSING_ID }],
      ["un cuerpo vacío", {}],
    ])("rechaza %s sin cambiar nada", async (_name, body) => {
      const person = await openSession(api);
      await role(person.id, body).expect(400, { code: "VALIDATION_ERROR" });
      expect(await api.prisma.user.findUniqueOrThrow({ where: { id: person.id } })).toMatchObject({
        role: "LISTENER",
      });
    });

    it("rechaza un id que no es un UUID", async () => {
      await role("1", { role: "ADMIN" }).expect(400, { code: "VALIDATION_ERROR" });
    });

    it("si falla el historial, el rol tampoco cambia", async () => {
      const person = await openSession(api);
      await api.prisma.$executeRawUnsafe(`
        CREATE FUNCTION fail_role_change() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'historial roto a propósito'; END $$ LANGUAGE plpgsql`);
      await api.prisma.$executeRawUnsafe(`
        CREATE TRIGGER fail_role_change BEFORE INSERT ON role_changes
        FOR EACH ROW EXECUTE FUNCTION fail_role_change()`);
      try {
        await role(person.id, { role: "ADMIN" }).expect(500, { code: "INTERNAL_ERROR" });
      } finally {
        await api.prisma.$executeRawUnsafe("DROP TRIGGER fail_role_change ON role_changes");
        await api.prisma.$executeRawUnsafe("DROP FUNCTION fail_role_change()");
      }
      expect(await api.prisma.user.findUniqueOrThrow({ where: { id: person.id } })).toMatchObject({
        role: "LISTENER",
      });
    });
  });

  describe("historial de cambios de rol", () => {
    const history = async (query: Record<string, string> = {}) =>
      RoleChangeListSchema.parse(
        (await http().get("/api/admin/role-changes").query(query).set(superadmin.auth).expect(200))
          .body,
      );

    it("muestra quién, de qué rol a cuál, quién lo hizo y cuándo, lo más reciente arriba", async () => {
      const first = await openSession(api);
      const second = await openSession(api);
      await role(first.id, { role: "ADMIN" }).expect(200);
      await role(second.id, { role: "ADMIN" }).expect(200);

      const { items } = await history();
      const lines = items.filter((line) => [first.id, second.id].includes(line.user?.id ?? ""));
      expect(lines).toMatchObject([
        {
          user: { id: second.id, displayName: second.user.name },
          fromRole: "LISTENER",
          toRole: "ADMIN",
        },
        { user: { id: first.id, displayName: first.user.name } },
      ]);
      expect(lines[0]?.changedBy).toMatchObject({ id: superadmin.id });
    });

    it("si la persona borra su cuenta, sus líneas siguen como usuario eliminado", async () => {
      const person = await openSession(api);
      await role(person.id, { role: "ADMIN" }).expect(200);
      await role(person.id, { role: "LISTENER" }).expect(200);
      const ids = (await historyOf(person.id)).map((line) => line.id);

      await http()
        .delete("/api/users/me")
        .set(person.auth)
        .send({ email: person.user.email })
        .expect(204);

      const { items } = await history();
      const lines = items.filter((line) => ids.includes(line.id));
      expect(lines).toHaveLength(2);
      for (const line of lines) {
        expect(line.user).toBeNull();
        expect(line.changedBy).toMatchObject({ id: superadmin.id });
      }
    });

    it("rechaza campos desconocidos", async () => {
      await http()
        .get("/api/admin/role-changes")
        .query({ userId: superadmin.id })
        .set(superadmin.auth)
        .expect(400, { code: "VALIDATION_ERROR" });
    });
  });
});
