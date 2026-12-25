import { Controller, Get, Logger } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AllowPendingOnboarding, RequireRole } from "../src/auth/auth.decorators.js";
import { hashToken } from "../src/auth/tokens.js";
import {
  CSRF,
  cookiePair,
  googleUser,
  logout,
  newIp,
  openSession,
  passReuseGrace,
  refresh,
  setCookieOf,
  signIn,
} from "./support/client.ts";
import { type TestApi, startTestApi } from "./support/test-api.ts";
import { TEST_SUPERADMIN_EMAIL, TEST_WEB_ORIGIN } from "./support/test-env.ts";

const DAY = 24 * 60 * 60 * 1000;

/** F-01 no tiene endpoints de Admin: estos solo existen en los tests. */
@Controller("test")
class RolesTestController {
  @Get("listener")
  listener() {
    return { ok: true };
  }
  @Get("pending")
  @AllowPendingOnboarding()
  pending() {
    return { ok: true };
  }
  @Get("admin")
  @RequireRole("ADMIN")
  admin() {
    return { ok: true };
  }
  @Get("superadmin")
  @RequireRole("SUPERADMIN")
  superadmin() {
    return { ok: true };
  }
}

describe("acceso, sesión y roles", () => {
  let api: TestApi;
  const server = () => api.app.getHttpServer();
  const get = (path: string, headers: Record<string, string> = {}) =>
    request(server()).get(path).set(headers);
  /** Simula que han pasado `days` días para una sesión. */
  const age = async (userId: string, days: number) => {
    for (const session of await api.prisma.session.findMany({ where: { userId } })) {
      const back = (date: Date) => new Date(date.getTime() - days * DAY);
      await api.prisma.session.update({
        where: { id: session.id },
        data: {
          createdAt: back(session.createdAt),
          lastUsedAt: back(session.lastUsedAt),
          expiresAt: back(session.expiresAt),
          familyExpiresAt: back(session.familyExpiresAt),
        },
      });
    }
  };

  beforeAll(async () => {
    api = await startTestApi([RolesTestController]);
  });
  afterAll(() => api?.close());
  beforeEach(() => {
    api.google.deny = false;
  });

  describe("acceso con Google", () => {
    it("lleva a Google con state, PKCE y solo los permisos necesarios", async () => {
      const response = await get("/api/auth/google", { "X-Forwarded-For": newIp() }).expect(302);
      const url = new URL(response.headers.location!);
      expect(url.searchParams.get("scope")).toBe("openid email profile");
      expect(url.searchParams.get("state")).toMatch(/^[\w-]{32}$/);
      expect(url.searchParams.get("code_challenge_method")).toBe("S256");
      const cookie = setCookieOf(response, "oauth_state")!;
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("SameSite=Lax");
      expect(cookie).toContain("Path=/api/auth/google");
    });

    it("la primera vez crea una cuenta de Oyente y lleva a la bienvenida", async () => {
      const user = googleUser({ email: "Nueva.Persona@Example.test" });
      const { callback, location } = await signIn(api, user, {
        query: { returnTo: "/es/privacidad" },
      });

      expect(location).toBe(
        `${TEST_WEB_ORIGIN}/es/bienvenida?returnTo=${encodeURIComponent("/es/privacidad")}`,
      );
      const saved = await api.prisma.user.findUniqueOrThrow({ where: { googleSubject: user.sub } });
      expect(saved).toMatchObject({
        email: "nueva.persona@example.test",
        displayName: user.name,
        role: "LISTENER",
        level: "BEGINNER",
        locale: "es",
        legalAcceptedAt: null,
        legalVersion: null,
      });
      const cookie = setCookieOf(callback, "refresh_token")!;
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("SameSite=Lax");
      expect(cookie).toContain("Path=/api/auth");
    });

    it("no guarda el token de refresco, solo su hash, y no lo pone en la dirección", async () => {
      const { location, refreshCookie } = await signIn(api, googleUser());
      const token = refreshCookie.split("=")[1]!;
      expect(location).not.toContain(token);
      const session = await api.prisma.session.findUniqueOrThrow({
        where: { refreshTokenHash: hashToken(token) },
      });
      expect(JSON.stringify(session)).not.toContain(token);
    });

    it("quien ya aceptó los textos vuelve a su página sin crear otra cuenta", async () => {
      const { user } = await openSession(api);
      const { location } = await signIn(api, user, { query: { returnTo: "/ca/condicions?a=1" } });
      expect(location).toBe(`${TEST_WEB_ORIGIN}/ca/condicions?a=1`);
      expect(await api.prisma.user.count({ where: { googleSubject: user.sub } })).toBe(1);
    });

    it("quien no ha aceptado ve otra vez la bienvenida", async () => {
      const user = googleUser();
      await signIn(api, user);
      const { location } = await signIn(api, user);
      expect(location).toBe(`${TEST_WEB_ORIGIN}/es/bienvenida`);
    });

    it("dos primeros accesos a la vez crean una sola cuenta", async () => {
      const user = googleUser();
      await Promise.all([signIn(api, user), signIn(api, user), signIn(api, user)]);
      expect(await api.prisma.user.count({ where: { googleSubject: user.sub } })).toBe(1);
    });

    it("al cambiar de correo en Google conserva la cuenta y actualiza el correo", async () => {
      const { user, id } = await openSession(api);
      await signIn(api, { ...user, email: "otro-correo@example.test" });
      expect(await api.prisma.user.findUniqueOrThrow({ where: { id } })).toMatchObject({
        googleSubject: user.sub,
        email: "otro-correo@example.test",
      });
    });

    it("con el correo sin verificar no crea la cuenta ni abre sesión", async () => {
      const user = googleUser({ email_verified: false });
      const { location, refreshCookie } = await signIn(api, user, {
        query: { returnTo: "/ca/condicions" },
      });
      const url = new URL(location);
      expect(url.pathname).toBe("/ca/entrar");
      expect(url.searchParams.get("error")).toBe("EMAIL_NOT_VERIFIED");
      expect(url.searchParams.get("returnTo")).toBe("/ca/condicions");
      expect(refreshCookie).toBe("");
      expect(await api.prisma.user.count({ where: { googleSubject: user.sub } })).toBe(0);
    });

    it("si cancela en Google vuelve a la página de acceso con un aviso", async () => {
      api.google.deny = true;
      const { location, refreshCookie } = await signIn(api, googleUser(), {
        query: { returnTo: "/ca/condicions" },
      });
      const url = new URL(location);
      expect(url.pathname).toBe("/ca/entrar");
      expect(url.searchParams.get("error")).toBe("AUTH_PROVIDER_FAILED");
      expect(url.searchParams.get("returnTo")).toBe("/ca/condicions");
      expect(refreshCookie).toBe("");
    });

    it.each([
      ["otro state", "otro", true],
      ["sin la cookie", null, false],
    ])("rechaza la vuelta de Google con %s", async (_name, state, withCookie) => {
      const user = googleUser();
      api.google.nextUser = user;
      const start = await get("/api/auth/google", { "X-Forwarded-For": newIp() });
      const atGoogle = await fetch(start.headers.location!, { redirect: "manual" });
      const back = new URL(atGoogle.headers.get("location")!);
      if (state !== null) back.searchParams.set("state", state);
      const response = await get(back.pathname + back.search, {
        "X-Forwarded-For": newIp(),
        Cookie: withCookie ? cookiePair(start, "oauth_state") : "",
      }).expect(302);
      expect(response.headers.location).toBe(
        `${TEST_WEB_ORIGIN}/es/entrar?error=AUTH_PROVIDER_FAILED`,
      );
      expect(setCookieOf(response, "refresh_token")).toBeUndefined();
      expect(await api.prisma.user.count({ where: { googleSubject: user.sub } })).toBe(0);
    });

    it.each(["https://malo.example/es", "//malo.example", "/api/auth/google"])(
      "ignora la página de retorno %s y va a la portada",
      async (returnTo) => {
        const { user } = await openSession(api);
        const { location } = await signIn(api, user, { query: { returnTo } });
        expect(location).toBe(`${TEST_WEB_ORIGIN}/es`);
      },
    );
  });

  describe("idioma de la cuenta nueva", () => {
    it.each([
      ["navegador en catalán", { "Accept-Language": "ca-ES,ca;q=0.9,es;q=0.8" }, "ca"],
      ["navegador en francés", { "Accept-Language": "fr-FR,fr;q=0.9" }, "es"],
      ["sin idioma", {}, "es"],
      ["eligió catalán en la app", { "Accept-Language": "es", Cookie: "locale=ca" }, "ca"],
      ["cookie manipulada", { "Accept-Language": "ca", Cookie: "locale=xx" }, "ca"],
    ])("%s", async (_name, headers, locale) => {
      const user = googleUser();
      const { location } = await signIn(api, user, { headers: headers as Record<string, string> });
      expect(new URL(location).pathname).toMatch(new RegExp(`^/${locale}/`));
      const saved = await api.prisma.user.findUniqueOrThrow({ where: { googleSubject: user.sub } });
      expect(saved.locale).toBe(locale);
    });
  });

  describe("foto", () => {
    const avatarOf = async (sub: string) =>
      (await api.prisma.user.findUniqueOrThrow({ where: { googleSubject: sub } })).avatarUrl;

    it("guarda la dirección y la actualiza en el siguiente acceso", async () => {
      const user = googleUser({ picture: "https://lh3.googleusercontent.com/a/uno=s96-c" });
      await signIn(api, user);
      expect(await avatarOf(user.sub)).toBe(user.picture);
      await signIn(api, { ...user, picture: "https://lh3.googleusercontent.com/a/dos=s96-c" });
      expect(await avatarOf(user.sub)).toBe("https://lh3.googleusercontent.com/a/dos=s96-c");
    });

    it("descarta una dirección que no es de Google y deja entrar", async () => {
      const user = googleUser({ picture: "https://googleusercontent.com.malo.example/a" });
      const { refreshCookie } = await signIn(api, user);
      expect(refreshCookie).not.toBe("");
      expect(await avatarOf(user.sub)).toBeNull();
    });
  });

  describe("sesión", () => {
    it("renovar da un token de acceso y cambia el de refresco", async () => {
      const { refreshCookie } = await signIn(api, googleUser());
      const response = await refresh(api, refreshCookie).expect(200);
      expect(response.body).toEqual({ accessToken: expect.any(String), expiresIn: 900 });
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(cookiePair(response, "refresh_token")).not.toBe(refreshCookie);
    });

    it("sigue abierta a los 29 días y el plazo vuelve a ser de 30", async () => {
      const { id, cookie } = await openSession(api);
      await age(id, 29);
      const response = await refresh(api, cookie).expect(200);
      const latest = await api.prisma.session.findFirstOrThrow({
        where: { userId: id, revokedAt: null },
      });
      expect(Math.round((latest.expiresAt.getTime() - Date.now()) / DAY)).toBe(30);
      expect(setCookieOf(response, "refresh_token")).toMatch(/Max-Age=259\d{4}/);
    });

    it("caduca tras más de 30 días sin usarla", async () => {
      const { id, cookie } = await openSession(api);
      await age(id, 30.1);
      const response = await refresh(api, cookie).expect(401, { code: "UNAUTHORIZED" });
      expect(cookiePair(response, "refresh_token")).toBe("refresh_token=");
    });

    it("dura como máximo 90 días aunque se use", async () => {
      const session = await openSession(api);
      let { cookie } = session;
      for (let i = 0; i < 4; i++) {
        await age(session.id, 22);
        cookie = cookiePair(await refresh(api, cookie).expect(200), "refresh_token");
      }
      await age(session.id, 2.1);
      await refresh(api, cookie).expect(401, { code: "UNAUTHORIZED" });
    });

    it("presentar un token cambiado hace más de 30 segundos cierra esa sesión, y solo esa", async () => {
      const user = googleUser();
      const { cookie: used, auth, id } = await openSession(api, user);
      const other = await openSession(api, user);
      const current = cookiePair(await refresh(api, used).expect(200), "refresh_token");
      await passReuseGrace(api, id);

      await refresh(api, used).expect(401, { code: "UNAUTHORIZED" });

      await refresh(api, current).expect(401);
      await get("/api/users/me", auth).expect(401);
      await get("/api/users/me", other.auth).expect(200);
    });

    describe("margen de 30 segundos (ADR 0008)", () => {
      const liveTokens = (userId: string) =>
        api.prisma.session.count({ where: { userId, revokedAt: null } });

      it("el token anterior aún renueva, sin cerrar la sesión ni dar la alarma", async () => {
        const warn = vi.spyOn(Logger.prototype, "warn");
        const { cookie: previous, id, auth } = await openSession(api);
        const lost = cookiePair(await refresh(api, previous).expect(200), "refresh_token");

        const response = await refresh(api, previous).expect(200);
        const current = cookiePair(response, "refresh_token");

        expect(current).not.toBe(lost);
        expect(response.body).toEqual({ accessToken: expect.any(String), expiresIn: 900 });
        expect(await liveTokens(id)).toBe(2);
        await get("/api/users/me", auth).expect(200);
        expect(warn.mock.calls.flat().map((arg) => JSON.stringify(arg))).not.toContainEqual(
          expect.stringContaining("REFRESH_TOKEN_REUSED"),
        );
        warn.mockRestore();
        await refresh(api, current).expect(200);
      });

      it("al usar uno de los dos tokens, el otro deja de valer y presentarlo cierra la sesión", async () => {
        const { cookie: previous, id, auth } = await openSession(api);
        const lost = cookiePair(await refresh(api, previous).expect(200), "refresh_token");
        const current = cookiePair(await refresh(api, previous).expect(200), "refresh_token");

        const next = cookiePair(await refresh(api, current).expect(200), "refresh_token");
        expect(await liveTokens(id)).toBe(1);

        await refresh(api, lost).expect(401, { code: "UNAUTHORIZED" });
        await refresh(api, next).expect(401);
        await get("/api/users/me", auth).expect(401);
      });

      it("vale también el primero que se dio, y entonces deja de valer el otro", async () => {
        const { cookie: previous, id } = await openSession(api);
        const first = cookiePair(await refresh(api, previous).expect(200), "refresh_token");
        const second = cookiePair(await refresh(api, previous).expect(200), "refresh_token");

        await refresh(api, first).expect(200);
        expect(await liveTokens(id)).toBe(1);
        await refresh(api, second).expect(401);
      });

      it("dos renovaciones a la vez con el mismo token: las dos funcionan", async () => {
        const { cookie, id, auth } = await openSession(api);
        const responses = await Promise.all([refresh(api, cookie), refresh(api, cookie)]);
        expect(responses.map((response) => response.status)).toEqual([200, 200]);
        expect(await liveTokens(id)).toBe(2);
        await get("/api/users/me", auth).expect(200);
      });

      it("después de cerrar la sesión no hay margen", async () => {
        const { cookie: previous, id } = await openSession(api);
        const current = cookiePair(await refresh(api, previous).expect(200), "refresh_token");
        await logout(api, current).expect(204);

        await refresh(api, previous).expect(401, { code: "UNAUTHORIZED" });
        await refresh(api, current).expect(401);
        expect(await liveTokens(id)).toBe(0);
      });

      it("un token anulado al cerrar la sesión, sin cambiarse, tampoco tiene margen", async () => {
        const { cookie, id } = await openSession(api);
        await logout(api, cookie).expect(204);
        await refresh(api, cookie).expect(401);
        expect(await liveTokens(id)).toBe(0);
      });

      it("si la sesión ya caducó, el margen no la reabre", async () => {
        const { cookie: previous, id } = await openSession(api);
        await refresh(api, previous).expect(200);
        await age(id, 30.1);
        await refresh(api, previous).expect(401);
        expect(await liveTokens(id)).toBe(0);
      });
    });

    it("cerrar la sesión corta el acceso al momento, solo en ese dispositivo", async () => {
      const user = googleUser();
      const phone = await openSession(api, user);
      const laptop = await openSession(api, user);

      const response = await logout(api, phone.cookie).expect(204);

      expect(cookiePair(response, "refresh_token")).toBe("refresh_token=");
      await get("/api/users/me", phone.auth).expect(401, { code: "UNAUTHORIZED" });
      await refresh(api, phone.cookie).expect(401);
      await get("/api/users/me", laptop.auth).expect(200);
      await refresh(api, laptop.cookie).expect(200);
    });

    it("cerrar mientras se renueva no deja la sesión abierta", async () => {
      const { id, cookie } = await openSession(api);
      await Promise.all([refresh(api, cookie), logout(api, cookie)]);
      expect(await api.prisma.session.count({ where: { userId: id, revokedAt: null } })).toBe(0);
    });

    it("cerrar sin sesión no falla", async () => {
      await logout(api, "").expect(204);
      await logout(api, "refresh_token=inventado").expect(204);
    });

    it.each(["refresh", "logout"])("%s sin la cabecera contra CSRF: FORBIDDEN", async (action) => {
      const { cookie, auth } = await openSession(api);
      await request(server())
        .post(`/api/auth/${action}`)
        .set("X-Forwarded-For", newIp())
        .set("Cookie", cookie)
        .expect(403, { code: "FORBIDDEN" });
      await get("/api/users/me", auth).expect(200);
    });

    it("renovar sin cookie o con una inventada: UNAUTHORIZED", async () => {
      await refresh(api, "").expect(401, { code: "UNAUTHORIZED" });
      await refresh(api, `refresh_token=${"a".repeat(43)}`).expect(401);
    });

    it("al entrar se borran las sesiones que pasaron de su límite", async () => {
      const { user, id } = await openSession(api);
      await age(id, 91);
      await signIn(api, user);
      expect(await api.prisma.session.count({ where: { userId: id } })).toBe(1);
    });
  });

  describe("roles", () => {
    it.each([
      ["Oyente", "LISTENER", 200, 403, 403],
      ["Admin", "ADMIN", 200, 200, 403],
    ] as const)("%s", async (_name, role, listener, admin, superadmin) => {
      const { id, auth } = await openSession(api);
      await api.prisma.user.update({ where: { id }, data: { role } });
      await get("/api/test/listener", auth).expect(listener);
      await get("/api/test/admin", auth).expect(admin);
      await get("/api/test/superadmin", auth).expect(superadmin, { code: "FORBIDDEN" });
    });

    it("sin sesión, todo endpoint sin marcar responde UNAUTHORIZED", async () => {
      for (const path of ["listener", "pending", "admin", "superadmin"]) {
        await get(`/api/test/${path}`).expect(401, { code: "UNAUTHORIZED" });
      }
      await get("/api/test/listener", { Authorization: "Bearer a.b.c" }).expect(401);
    });

    it("quitar el rol tiene efecto en la siguiente petición", async () => {
      const { id, auth } = await openSession(api);
      await api.prisma.user.update({ where: { id }, data: { role: "ADMIN" } });
      await get("/api/test/admin", auth).expect(200);
      await api.prisma.user.update({ where: { id }, data: { role: "LISTENER" } });
      await get("/api/test/admin", auth).expect(403, { code: "FORBIDDEN" });
    });

    it("el correo de SUPERADMIN_EMAIL es SuperAdmin y en la base sigue siendo Oyente", async () => {
      const user = googleUser({ email: TEST_SUPERADMIN_EMAIL.toUpperCase() });
      const { id, auth } = await openSession(api, user);
      await get("/api/test/superadmin", auth).expect(200);
      expect((await get("/api/users/me", auth)).body.role).toBe("SUPERADMIN");
      expect((await api.prisma.user.findUniqueOrThrow({ where: { id } })).role).toBe("LISTENER");

      await signIn(api, { ...user, email: "ya-no@example.test" });
      await get("/api/test/superadmin", auth).expect(403);
    });

    it("una cuenta pendiente solo usa lo permitido, aunque sea Admin", async () => {
      const { id, auth } = await openSession(api, googleUser(), { accept: false });
      await api.prisma.user.update({ where: { id }, data: { role: "ADMIN" } });
      await get("/api/test/pending", auth).expect(200);
      await get("/api/test/listener", auth).expect(403, { code: "ONBOARDING_REQUIRED" });
      await get("/api/test/admin", auth).expect(403, { code: "ONBOARDING_REQUIRED" });
    });
  });

  describe("protección", () => {
    it("admite 20 peticiones por minuto e IP en todo /api/auth", async () => {
      const ip = { "X-Forwarded-For": newIp() };
      for (let i = 0; i < 10; i++) {
        await get("/api/auth/google", ip).expect(302);
        await request(server()).post("/api/auth/refresh").set(ip).set(CSRF).expect(401);
      }
      await get("/api/auth/google", ip).expect(429, { code: "RATE_LIMITED" });
      await request(server()).post("/api/auth/logout").set(ip).set(CSRF).expect(429);
      await get("/api/auth/google", { "X-Forwarded-For": newIp() }).expect(302);
    });

    it("una IP inventada por el cliente no salta el límite", async () => {
      const ip = newIp();
      for (let i = 0; i < 20; i++) {
        await get("/api/auth/google", { "X-Forwarded-For": `${newIp()}, ${ip}` }).expect(302);
      }
      await get("/api/auth/google", { "X-Forwarded-For": `${newIp()}, ${ip}` }).expect(429);
    });

    it("pone las cabeceras de seguridad y no permite CORS", async () => {
      const response = await get("/api/users/me", { Origin: "https://malo.example" }).expect(401);
      expect(response.headers["content-security-policy"]).toBeDefined();
      expect(response.headers["x-powered-by"]).toBeUndefined();
      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    });

    it("una ruta desconocida o un JSON roto responden solo con su código", async () => {
      await get("/api/no-existe").expect(404, { code: "NOT_FOUND" });
      const { auth } = await openSession(api);
      await request(server())
        .patch("/api/users/me")
        .set(auth)
        .set("Content-Type", "application/json")
        .send("{roto")
        .expect(400, { code: "VALIDATION_ERROR" });
    });

    it("registra los eventos con el id interno, sin datos personales ni tokens", async () => {
      const lines: string[] = [];
      // Los eventos llegan como objeto ({ event, userId }) seguido del mensaje (F-18).
      const asText = (arg: unknown) => (typeof arg === "string" ? arg : JSON.stringify(arg));
      const capture = (...args: unknown[]) => void lines.push(args.map(asText).join(" "));
      const log = vi.spyOn(Logger.prototype, "log").mockImplementation(capture);
      const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(capture);
      const session = await openSession(api);
      await refresh(api, session.cookie);
      await passReuseGrace(api, session.id);
      await refresh(api, session.cookie); // ya usado
      const again = await openSession(api, session.user);
      await logout(api, again.cookie);
      const last = await openSession(api, session.user);
      await request(server())
        .delete("/api/users/me")
        .set(last.auth)
        .send({ email: session.user.email })
        .expect(204);
      log.mockRestore();
      warn.mockRestore();

      const text = lines.join("\n");
      expect(lines.filter((line) => line.includes(session.id)).length).toBeGreaterThanOrEqual(6);
      expect(text).not.toContain(session.user.email);
      expect(text).not.toContain(session.user.name);
      expect(text).not.toContain(session.cookie.split("=")[1]);
    });
  });
});
