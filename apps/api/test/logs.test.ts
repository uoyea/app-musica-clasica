import { Controller, Get, Param } from "@nestjs/common";
import { LogDetailSchema, LogListSchema, LogSummarySchema } from "@music/schemas";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Public } from "../src/auth/auth.decorators.js";
import { LogRetentionService } from "../src/logs/log-retention.service.js";
import { LogWriterService } from "../src/logs/log-writer.service.js";
import {
  googleUser,
  logout,
  newIp,
  openSession,
  passReuseGrace,
  refresh,
  signIn,
} from "./support/client.ts";
import { type TestApi, startTestApi } from "./support/test-api.ts";
import { TEST_SUPERADMIN_EMAIL } from "./support/test-env.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MISSING_ID = "0194b7a0-0000-7000-8000-00000000dead";
const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.Sfl_KxwRJSMeKKF2QT4fwpMeJf36POk6yJV";

/** Provoca fallos del servidor. Solo existe en los tests. */
@Controller("test-errors")
class FailingTestController {
  // Público solo en los tests: así el fallo no depende de la sesión.
  @Get(":id")
  @Public()
  fail(@Param("id") id: string): never {
    throw new Error(`Fallo leyendo ${id} para ana@example.test con ${JWT}`);
  }
}

type Session = Awaited<ReturnType<typeof openSession>>;

describe("logs técnicos", () => {
  let api: TestApi;
  let superadmin: Session;
  const http = () => request(api.app.getHttpServer());
  const flush = () => api.app.get(LogWriterService).flush();
  const event = async (name: string, userId?: string) => {
    await flush();
    return api.prisma.appLog.findFirst({
      where: { meta: { path: ["event"], equals: name }, ...(userId ? { userId } : {}) },
      orderBy: { createdAt: "desc" },
    });
  };
  const clientLog = (body: object, ip = newIp()) =>
    http().post("/api/logs/client").set("X-Forwarded-For", ip).send(body);

  beforeAll(async () => {
    api = await startTestApi([FailingTestController]);
    superadmin = await openSession(api, googleUser({ email: TEST_SUPERADMIN_EMAIL }));
  });
  afterAll(() => api?.close());

  describe("qué se guarda", () => {
    it("un fallo 500 queda como error, con su ruta sin parámetros y su traza", async () => {
      const id = `pieza-${Date.now()}`;
      await http().get(`/api/test-errors/${id}`).expect(500, { code: "INTERNAL_ERROR" });
      await flush();

      const log = await api.prisma.appLog.findFirstOrThrow({
        where: { path: "/api/test-errors/:id", status: 500 },
        orderBy: { createdAt: "desc" },
      });
      expect(log).toMatchObject({ level: "ERROR", source: "SERVER", method: "GET" });
      expect(log.requestId).toBeTruthy();
      expect(log.durationMs).toBeGreaterThanOrEqual(0);
      expect(log.stack).toContain("FailingTestController.fail");
      // La ruta va sin parámetros; el mensaje es el del error, tal cual.
      expect(log.path).not.toContain(id);
    });

    it("tapa los correos y los tokens del mensaje y de la traza", async () => {
      await http().get(`/api/test-errors/x`).expect(500);
      await flush();
      const logs = await api.prisma.appLog.findMany({ where: { path: "/api/test-errors/:id" } });
      const text = JSON.stringify(logs);
      expect(text).not.toContain("ana@example.test");
      expect(text).not.toContain(JWT);
      expect(text).toContain("***");
    });

    it("no guarda las respuestas 400, 401, 403 ni 404", async () => {
      const listener = await openSession(api);
      await http().get("/api/admin/users").query({ page: "0" }).set(superadmin.auth).expect(400);
      await http().get("/api/users/me").expect(401);
      await http().get("/api/admin/stats").set(listener.auth).expect(403);
      await http().get("/api/no-existe").expect(404);
      await flush();
      expect(await api.prisma.appLog.count({ where: { status: { gte: 400, lt: 500 } } })).toBe(0);
    });

    it("nunca guarda la IP, las cookies ni la cabecera de autorización", async () => {
      await http()
        .get("/api/test-errors/x")
        .set("X-Forwarded-For", "203.0.113.77")
        .set("Cookie", "refresh_token=secreto-de-cookie")
        .set("Authorization", "Bearer secreto-de-cabecera")
        .expect(500);
      await flush();
      const text = JSON.stringify(await api.prisma.appLog.findMany());
      for (const secret of ["203.0.113.77", "secreto-de-cookie", "secreto-de-cabecera"]) {
        expect(text).not.toContain(secret);
      }
    });

    it("las entradas y salidas quedan como información, con el id interno", async () => {
      const user = googleUser();
      const { refreshCookie } = await signIn(api, user);
      const { id } = await api.prisma.user.findUniqueOrThrow({
        where: { googleSubject: user.sub },
      });
      expect(await event("SIGN_IN", id)).toMatchObject({ level: "INFO", source: "SERVER" });

      await logout(api, refreshCookie).expect(204);
      expect(await event("SIGN_OUT", id)).toMatchObject({ level: "INFO" });
      expect(
        JSON.stringify(await api.prisma.appLog.findMany({ where: { userId: id } })),
      ).not.toContain(user.email);
    });

    it("el borrado de una cuenta queda como información", async () => {
      const person = await openSession(api);
      await http()
        .delete("/api/users/me")
        .set(person.auth)
        .send({ email: person.user.email })
        .expect(204);
      expect(await event("ACCOUNT_DELETED", person.id)).toMatchObject({ level: "INFO" });
    });

    it("reutilizar un token de refresco queda como aviso", async () => {
      const user = googleUser();
      const { refreshCookie } = await signIn(api, user);
      await refresh(api, refreshCookie).expect(200);
      const { id } = await api.prisma.user.findUniqueOrThrow({
        where: { googleSubject: user.sub },
      });
      await passReuseGrace(api, id);
      await refresh(api, refreshCookie).expect(401);
      expect(await event("REFRESH_TOKEN_REUSED")).toMatchObject({
        level: "WARN",
        source: "SERVER",
      });
    });
  });

  describe("errores del navegador (POST /api/logs/client)", () => {
    it("los recoge también de un visitante, con origen Web y la ruta sin parámetros", async () => {
      const message = `TypeError: x is undefined ${Date.now()}`;
      await clientLog({
        message,
        path: "/es/perfil?code=abc#arriba",
        stack: "at Perfil (perfil.js:1:1)",
      }).expect(204);
      await flush();
      const log = await api.prisma.appLog.findFirstOrThrow({ where: { message } });
      expect(log).toMatchObject({
        level: "ERROR",
        source: "WEB",
        path: "/es/perfil",
        userId: null,
        stack: "at Perfil (perfil.js:1:1)",
      });
    });

    it("guarda el HTML tal cual, como texto", async () => {
      const message = `<img src=x onerror=alert(1)> ${Date.now()}`;
      await clientLog({ message, path: "/es" }).expect(204);
      await flush();
      const { id } = await api.prisma.appLog.findFirstOrThrow({ where: { message } });
      const response = await http().get(`/api/admin/logs/${id}`).set(superadmin.auth).expect(200);
      expect(response.headers["content-type"]).toMatch(/^application\/json/);
      expect(response.body.message).toBe(message);
    });

    it("tapa los correos y los tokens", async () => {
      const marker = `marca-${Date.now()}`;
      await clientLog({
        message: `${marker} de pepa@example.test`,
        path: "/es",
        stack: JWT,
      }).expect(204);
      await flush();
      const log = await api.prisma.appLog.findFirstOrThrow({
        where: { message: { startsWith: marker } },
      });
      expect(log.message).toBe(`${marker} de ***`);
      expect(log.stack).toBe("***");
    });

    it.each([
      { message: "Error", path: "/es", level: "INFO" },
      { message: "Error", path: "/es", userId: MISSING_ID },
      { message: "", path: "/es" },
      { message: "a".repeat(1001), path: "/es" },
      { message: "Error", path: "https://otra.web/" },
      { message: "Error", path: "/es", stack: "a".repeat(8001) },
    ])("rechaza %j", async (body) => {
      await clientLog(body).expect(400, { code: "VALIDATION_ERROR" });
    });

    it("admite 10 por minuto y por IP", async () => {
      const ip = newIp();
      for (let n = 0; n < 10; n++)
        await clientLog({ message: `ráfaga ${n}`, path: "/es" }, ip).expect(204);
      await clientLog({ message: "ráfaga 11", path: "/es" }, ip).expect(429, {
        code: "RATE_LIMITED",
      });
      await clientLog({ message: "otra IP", path: "/es" }).expect(204);
    });
  });

  describe("consulta en el panel", () => {
    const list = (query: Record<string, string>) =>
      http().get("/api/admin/logs").query(query).set(superadmin.auth);
    const range = (from: number, to: number) => ({
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
    });
    let base: number;
    let n = 0;

    beforeEach(async () => {
      // Un día distinto para cada test, lejos de los logs de los demás.
      base = Date.now() - (120 + ++n * 5) * DAY;
      await api.prisma.appLog.createMany({
        data: [
          { level: "ERROR", source: "SERVER", message: "error del día", createdAt: new Date(base) },
          {
            level: "WARN",
            source: "SERVER",
            message: "aviso del día",
            createdAt: new Date(base + HOUR),
          },
          {
            level: "ERROR",
            source: "WEB",
            message: "error web del día",
            createdAt: new Date(base + 2 * HOUR),
          },
          {
            level: "ERROR",
            source: "SERVER",
            message: "error de otro día",
            createdAt: new Date(base + 3 * DAY),
          },
          {
            level: "INFO",
            source: "SERVER",
            message: "con traza",
            requestId: "0194b7a0-0000-7000-8000-0000000000aa",
            stack: "Error: traza larga",
            createdAt: new Date(base + 3 * HOUR),
          },
        ],
      });
    });

    it("filtra por gravedad y fechas a la vez, con lo más reciente arriba", async () => {
      const response = await list({ ...range(base - HOUR, base + DAY), level: "ERROR" }).expect(
        200,
      );
      const { items, total } = LogListSchema.parse(response.body);
      expect(items.map((log) => log.message)).toEqual(["error web del día", "error del día"]);
      expect(total).toBe(2);
    });

    it("filtra por origen", async () => {
      const response = await list({ ...range(base - HOUR, base + DAY), source: "WEB" }).expect(200);
      expect(LogListSchema.parse(response.body).items.map((log) => log.message)).toEqual([
        "error web del día",
      ]);
    });

    it("filtra por id de petición", async () => {
      const response = await list({
        ...range(base - HOUR, base + DAY),
        requestId: "0194b7a0-0000-7000-8000-0000000000aa",
      }).expect(200);
      expect(LogListSchema.parse(response.body).items.map((log) => log.message)).toEqual([
        "con traza",
      ]);
    });

    it("la lista no trae las trazas; el detalle, sí", async () => {
      const response = await list(range(base - HOUR, base + DAY)).expect(200);
      const { items } = LogListSchema.parse(response.body);
      for (const item of items) LogSummarySchema.strict().parse(item);
      const withStack = items.find((log) => log.message === "con traza")!;

      const detail = await http()
        .get(`/api/admin/logs/${withStack.id}`)
        .set(superadmin.auth)
        .expect(200);
      expect(LogDetailSchema.strict().parse(detail.body)).toMatchObject({
        stack: "Error: traza larga",
      });
    });

    it("el detalle de un log que no existe responde LOG_NOT_FOUND", async () => {
      await http().get(`/api/admin/logs/${MISSING_ID}`).set(superadmin.auth).expect(404, {
        code: "LOG_NOT_FOUND",
      });
      await http()
        .get("/api/admin/logs/1")
        .set(superadmin.auth)
        .expect(400, { code: "VALIDATION_ERROR" });
    });

    it.each([
      {},
      { from: new Date().toISOString() },
      { from: "2026-12-25T10:00:00Z", to: "2026-12-24T10:00:00Z" },
      { from: "ayer", to: "hoy" },
      { from: "2026-12-24T10:00:00Z", to: "2026-12-25T10:00:00Z", level: "DEBUG" },
      { from: "2026-12-24T10:00:00Z", to: "2026-12-25T10:00:00Z", requestId: "x' OR 1=1" },
      { from: "2026-12-24T10:00:00Z", to: "2026-12-25T10:00:00Z", userId: MISSING_ID },
    ])("rechaza %j", async (query) => {
      await list(query as Record<string, string>).expect(400, { code: "VALIDATION_ERROR" });
    });
  });

  describe("limpieza", () => {
    it("borra los logs de más de 90 días y deja los demás", async () => {
      const now = Date.now();
      const [old, recent] = await Promise.all(
        [91, 89].map((days) =>
          api.prisma.appLog.create({
            data: {
              level: "INFO",
              source: "SERVER",
              message: `de hace ${days} días`,
              createdAt: new Date(now - days * DAY),
            },
          }),
        ),
      );
      await api.app.get(LogRetentionService).purgeExpired();
      expect(await api.prisma.appLog.findUnique({ where: { id: old!.id } })).toBeNull();
      expect(await api.prisma.appLog.findUnique({ where: { id: recent!.id } })).not.toBeNull();
    });
  });

  describe("con la base de datos caída", () => {
    it("la app sigue funcionando y el aviso sale por la consola", async () => {
      const warn = vi.spyOn(process.stderr, "write");
      let written: string[] = [];
      await api.prisma.$executeRawUnsafe("ALTER TABLE app_logs RENAME TO app_logs_off");
      try {
        await http().get("/api/test-errors/caida").expect(500, { code: "INTERNAL_ERROR" });
        await clientLog({ message: "sin base de datos", path: "/es" }).expect(204);
        await expect(flush()).resolves.toBeUndefined();
        await http().get("/health").expect(200);
        written = warn.mock.calls.map(([chunk]) => String(chunk));
      } finally {
        await api.prisma.$executeRawUnsafe("ALTER TABLE app_logs_off RENAME TO app_logs");
        warn.mockRestore();
      }
      expect(written.some((chunk) => chunk.includes("app_logs"))).toBe(true);
    });
  });
});
