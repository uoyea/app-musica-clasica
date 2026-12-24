import { AccountExportSchema, LEGAL_VERSION, MeSchema } from "@music/schemas";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cookiePair, googleUser, openSession, refresh } from "./support/client.ts";
import { type TestApi, startTestApi } from "./support/test-api.ts";

describe("cuenta (/api/users/me)", () => {
  let api: TestApi;
  const call = (method: "get" | "post" | "patch" | "delete", path = "", auth = {}) =>
    request(api.app.getHttpServer())[method](`/api/users/me${path}`).set(auth);
  const row = (id: string) => api.prisma.user.findUniqueOrThrow({ where: { id } });

  beforeAll(async () => {
    api = await startTestApi();
  });
  afterAll(() => api?.close());

  it("sin sesión, todos los endpoints responden UNAUTHORIZED", async () => {
    await call("get").expect(401, { code: "UNAUTHORIZED" });
    await call("post", "/onboarding").send({ legalAccepted: true }).expect(401);
    await call("patch").send({ level: "EXPERT" }).expect(401);
    await call("get", "/export").expect(401);
    await call("delete").send({ email: "a@example.test" }).expect(401);
  });

  it("GET devuelve el perfil propio y no se guarda en ninguna caché", async () => {
    const { user, auth } = await openSession(api, googleUser(), { accept: false });
    const response = await call("get", "", auth).expect(200);
    expect(MeSchema.strict().parse(response.body)).toEqual({
      email: user.email,
      displayName: user.name,
      avatarUrl: null,
      role: "LISTENER",
      locale: "es",
      level: "BEGINNER",
      onboardingPending: true,
    });
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  describe("bienvenida", () => {
    it.each([
      {},
      { legalAccepted: false },
      { legalAccepted: "true" },
      { legalAccepted: true, level: "GENIUS" },
      { legalAccepted: true, locale: "fr" },
      { legalAccepted: true, role: "ADMIN" },
    ])("rechaza %j y la cuenta sigue pendiente", async (body) => {
      const { id, auth } = await openSession(api, googleUser(), { accept: false });
      await call("post", "/onboarding", auth).send(body).expect(400, { code: "VALIDATION_ERROR" });
      expect(await row(id)).toMatchObject({ legalAcceptedAt: null, role: "LISTENER" });
    });

    it("con solo la casilla conserva los valores por defecto y guarda fecha y versión", async () => {
      const { id, auth } = await openSession(api, googleUser(), { accept: false });
      const response = await call("post", "/onboarding", auth)
        .send({ legalAccepted: true })
        .expect(200);
      expect(MeSchema.parse(response.body)).toMatchObject({
        onboardingPending: false,
        locale: "es",
        level: "BEGINNER",
      });
      const saved = await row(id);
      expect(saved.legalVersion).toBe(LEGAL_VERSION);
      expect(Date.now() - saved.legalAcceptedAt!.getTime()).toBeLessThan(60_000);
    });

    it("guarda el idioma y el nivel elegidos, y solo se completa una vez", async () => {
      const { id, auth } = await openSession(api, googleUser(), { accept: false });
      const body = { legalAccepted: true, locale: "ca", level: "EXPERT" };
      await call("post", "/onboarding", auth).send(body).expect(200);
      await call("post", "/onboarding", auth)
        .send({ legalAccepted: true, level: "BEGINNER" })
        .expect(409, { code: "ALREADY_ONBOARDED" });
      expect(await row(id)).toMatchObject({ locale: "ca", level: "EXPERT" });
    });
  });

  describe("cambiar el perfil", () => {
    it("guarda el idioma y el nivel", async () => {
      const { id, auth } = await openSession(api);
      const response = await call("patch", "", auth).send({ level: "INTERMEDIATE" }).expect(200);
      expect(response.body).toMatchObject({ level: "INTERMEDIATE", locale: "es" });
      await call("patch", "", auth).send({ locale: "ca" }).expect(200);
      expect(await row(id)).toMatchObject({ level: "INTERMEDIATE", locale: "ca" });
    });

    it.each([{}, { role: "ADMIN" }, { level: "EXPERT", role: "ADMIN" }, { locale: "en" }])(
      "rechaza %j sin cambiar nada",
      async (body) => {
        const { id, auth } = await openSession(api);
        const before = await row(id);
        await call("patch", "", auth).send(body).expect(400, { code: "VALIDATION_ERROR" });
        expect(await row(id)).toEqual(before);
      },
    );

    it("una cuenta pendiente recibe ONBOARDING_REQUIRED", async () => {
      const { auth } = await openSession(api, googleUser(), { accept: false });
      await call("patch", "", auth)
        .send({ level: "EXPERT" })
        .expect(403, { code: "ONBOARDING_REQUIRED" });
    });
  });

  describe("descargar los datos", () => {
    it("solo los propios, sin tokens ni hashes, también si está pendiente", async () => {
      const other = await openSession(api);
      const { user, id, auth, cookie } = await openSession(api, googleUser(), { accept: false });
      const response = await call("get", "/export", auth).expect(200);

      expect(response.headers["content-disposition"]).toMatch(/^attachment; filename=".+\.json"$/);
      const data = AccountExportSchema.strict().parse(response.body);
      expect(data.account).toMatchObject({ id, googleSubject: user.sub, email: user.email });
      // Entrar y renovar crea dos tokens, pero es una sola sesión.
      expect(data.sessions).toHaveLength(1);
      const text = JSON.stringify(response.body);
      expect(text).not.toContain(other.user.email);
      expect(text).not.toContain(other.id);
      expect(text).not.toContain(cookie.split("=")[1]);
      expect(text).not.toMatch(/[0-9a-f]{64}/);
      expect(text.toLowerCase()).not.toContain("hash");
    });
  });

  describe("borrar la cuenta", () => {
    it("con otro correo no borra nada", async () => {
      const { id, auth } = await openSession(api);
      await call("delete", "", auth)
        .send({ email: "otro@example.test" })
        .expect(400, { code: "ACCOUNT_EMAIL_MISMATCH" });
      await call("delete", "", auth).send({}).expect(400, { code: "VALIDATION_ERROR" });
      await row(id);
      await call("get", "", auth).expect(200);
    });

    it("borra los datos y todas las sesiones, y no toca los de los demás", async () => {
      const other = await openSession(api);
      const otherBefore = await row(other.id);
      const user = googleUser();
      const phone = await openSession(api, user);
      const laptop = await openSession(api, user);

      const response = await call("delete", "", phone.auth)
        .send({ email: ` ${user.email.toUpperCase()} ` })
        .expect(204);

      expect(cookiePair(response, "refresh_token")).toBe("refresh_token=");
      expect(await api.prisma.user.count({ where: { id: phone.id } })).toBe(0);
      expect(await api.prisma.session.count({ where: { userId: phone.id } })).toBe(0);
      await call("get", "", phone.auth).expect(401);
      await call("get", "", laptop.auth).expect(401);
      await refresh(api, laptop.cookie).expect(401);
      expect(await row(other.id)).toEqual(otherBefore);
      await call("get", "", other.auth).expect(200);
    });

    it("una cuenta pendiente se puede borrar, y al volver a entrar es una nueva", async () => {
      const user = googleUser();
      const { id, auth } = await openSession(api, user, { accept: false });
      await call("delete", "", auth).send({ email: user.email }).expect(204);
      const again = await openSession(api, user, { accept: false });
      expect(again.id).not.toBe(id);
    });
  });
});
