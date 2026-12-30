import {
  AccountExportSchema,
  AdminSheetRequestListSchema,
  NoticeListSchema,
  SheetRequestStateSchema,
  WorkDetailSchema,
} from "@music/schemas";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MAX_PENDING_REQUESTS } from "../src/sheets/sheets-config.js";
import { NoticesService } from "../src/sheets/notices.service.js";
import { googleUser, openSession } from "./support/client.ts";
import { type TestApi, startTestApi } from "./support/test-api.ts";
import { TEST_SUPERADMIN_EMAIL } from "./support/test-env.ts";

type Session = Awaited<ReturnType<typeof openSession>>;

let api: TestApi;
const http = () => request(api.app.getHttpServer());
let codes: string[] = [];

beforeAll(async () => {
  api = await startTestApi();
  const composer = await api.prisma.composer.create({
    data: {
      shortCode: "cmp01",
      openOpusId: "900",
      name: "Giacomo Puccini",
      nameEs: "Giacomo Puccini",
      nameCa: "Giacomo Puccini",
    },
  });
  const works = await Promise.all(
    Array.from({ length: MAX_PENDING_REQUESTS + 2 }, (_, index) =>
      api.prisma.work.create({
        data: {
          composerId: composer.id,
          openOpusId: `90${index}`,
          shortCode: `wrk0${index}`,
          title: `Messa ${index}`,
          titleEs: `Misa ${index}`,
          titleEsSource: "RULES",
          titleCa: `Missa ${index}`,
          titleCaSource: "RULES",
        },
      }),
    ),
  );
  codes = works.map((work) => work.shortCode);
});
afterAll(() => api?.close());
beforeEach(async () => {
  await api.prisma.$executeRaw`TRUNCATE notices, sheet_requests, generation_items`;
});

const ask = (code: string, auth: Record<string, string> = {}) =>
  http().post(`/api/works/${code}/sheet`).set(auth);
const state = async (code: string, auth: Record<string, string>) =>
  SheetRequestStateSchema.parse(
    (await http().get(`/api/works/${code}/sheet-request`).set(auth).expect(200)).body,
  );
const publicStatus = async (code: string) =>
  WorkDetailSchema.parse((await http().get(`/api/works/${code}?locale=es`).expect(200)).body)
    .sheetStatus;
const notices = async (auth: Record<string, string>, locale = "es") =>
  NoticeListSchema.parse(
    (await http().get(`/api/users/me/notices?locale=${locale}`).set(auth).expect(200)).body,
  ).items;
const listener = () => openSession(api, googleUser());

describe("pedir la ficha (F-03)", () => {
  it("sin ficha, la obra está sin pedir y se puede pedir; queda «Pendiente»", async () => {
    const ana: Session = await listener();
    expect(await publicStatus(codes[0]!)).toBe("NONE");
    expect(await state(codes[0]!, ana.auth)).toEqual({
      sheetStatus: "NONE",
      requested: false,
      pending: 0,
      limit: MAX_PENDING_REQUESTS,
    });
    const response = await ask(codes[0]!, ana.auth).expect(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(SheetRequestStateSchema.parse(response.body)).toEqual({
      sheetStatus: "PENDING",
      requested: true,
      pending: 1,
      limit: MAX_PENDING_REQUESTS,
    });
    expect(await publicStatus(codes[0]!)).toBe("PENDING");
  });

  it("dos personas: una sola petición con dos personas, y pedirla otra vez no duplica", async () => {
    const ana = await listener();
    const bea = await listener();
    await Promise.all([ask(codes[0]!, ana.auth).expect(200), ask(codes[0]!, bea.auth).expect(200)]);
    await ask(codes[0]!, ana.auth).expect(200);
    const items = await api.prisma.generationItem.findMany({ include: { requests: true } });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ origin: "REQUEST", subjectType: "WORK", status: "PENDING" });
    expect(items[0]!.requests.map((row) => row.userId).sort()).toEqual([ana.id, bea.id].sort());
  });

  it("la API pública no dice quién la ha pedido ni cuántos", async () => {
    const ana = await listener();
    await ask(codes[0]!, ana.auth).expect(200);
    const { body } = await http().get(`/api/works/${codes[0]}?locale=es`).expect(200);
    expect(JSON.stringify(body)).not.toContain(ana.id);
    expect(Object.keys(body).sort()).toEqual(Object.keys(WorkDetailSchema.shape).sort());
  });

  it(`con ${MAX_PENDING_REQUESTS} pendientes, la siguiente da REQUEST_LIST_FULL; el SuperAdmin no tiene límite`, async () => {
    const ana = await listener();
    for (const code of codes.slice(0, MAX_PENDING_REQUESTS)) await ask(code, ana.auth).expect(200);
    await ask(codes[MAX_PENDING_REQUESTS]!, ana.auth).expect(409, { code: "REQUEST_LIST_FULL" });
    // Sumarse a una que ya ha pedido no cuenta como otra.
    await ask(codes[0]!, ana.auth).expect(200);

    const superadmin = await openSession(api, googleUser({ email: TEST_SUPERADMIN_EMAIL }));
    for (const code of codes) await ask(code, superadmin.auth).expect(200);
    expect(await state(codes[0]!, superadmin.auth)).toMatchObject({
      pending: codes.length,
      limit: null,
    });
  });

  it("muchas peticiones a la vez no pasan del máximo", async () => {
    const ana = await listener();
    const responses = await Promise.all(codes.map((code) => ask(code, ana.auth)));
    expect(responses.filter((response) => response.status === 200)).toHaveLength(
      MAX_PENDING_REQUESTS,
    );
    expect(await api.prisma.sheetRequest.count({ where: { userId: ana.id } })).toBe(
      MAX_PENDING_REQUESTS,
    );
  });

  it("pedir no llama a la IA: no gasta usos de IA", async () => {
    const ana = await listener();
    await ask(codes[0]!, ana.auth).expect(200);
    expect(await api.prisma.aiUsage.count()).toBe(0);
  });

  it("una obra que no existe da WORK_NOT_FOUND, y un código mal formado, VALIDATION_ERROR", async () => {
    const ana = await listener();
    await ask("zzzzz", ana.auth).expect(404, { code: "WORK_NOT_FOUND" });
    await ask("NO", ana.auth).expect(400, { code: "VALIDATION_ERROR" });
    await http()
      .get("/api/works/zzzzz/sheet-request")
      .set(ana.auth)
      .expect(404, { code: "WORK_NOT_FOUND" });
  });

  it("sin sesión, pedir y consultar responden UNAUTHORIZED", async () => {
    await ask(codes[0]!).expect(401, { code: "UNAUTHORIZED" });
    await http().get(`/api/works/${codes[0]}/sheet-request`).expect(401, { code: "UNAUTHORIZED" });
    expect(await api.prisma.generationItem.count()).toBe(0);
  });

  it("con la bienvenida a medias, no se puede pedir", async () => {
    const { auth } = await openSession(api, googleUser(), { accept: false });
    await ask(codes[0]!, auth).expect(403, { code: "ONBOARDING_REQUIRED" });
  });

  it("cada persona ve solo su propia petición", async () => {
    const ana = await listener();
    const bea = await listener();
    await ask(codes[0]!, ana.auth).expect(200);
    expect(await state(codes[0]!, bea.auth)).toMatchObject({
      sheetStatus: "PENDING",
      requested: false,
      pending: 0,
    });
  });
});

describe("peticiones en el panel (F-22)", () => {
  let superadmin: Session;
  beforeAll(async () => {
    superadmin = await openSession(api, googleUser({ email: TEST_SUPERADMIN_EMAIL }));
  });
  const list = async () =>
    AdminSheetRequestListSchema.parse(
      (await http().get("/api/admin/sheet-requests?locale=es").set(superadmin.auth).expect(200))
        .body,
    );

  it("las ordena por personas y antigüedad, sin decir quiénes", async () => {
    const ana = await listener();
    const bea = await listener();
    await ask(codes[1]!, ana.auth).expect(200);
    await ask(codes[2]!, ana.auth).expect(200);
    await ask(codes[2]!, bea.auth).expect(200);
    const result = await list();
    expect(result.items.map((item) => [item.work.code, item.people])).toEqual([
      [codes[2], 2],
      [codes[1], 1],
    ]);
    expect(result.items[0]).toMatchObject({
      status: "PENDING",
      work: { title: "Misa 2", composer: "Giacomo Puccini" },
    });
    expect(result.total).toBe(2);
    expect(JSON.stringify(result)).not.toContain(ana.id);
  });

  it("descartar avisa a quienes la pidieron, deja de estar pendiente y se puede volver a pedir", async () => {
    const ana = await listener();
    const bea = await listener();
    await ask(codes[0]!, ana.auth).expect(200);
    await ask(codes[0]!, bea.auth).expect(200);
    const [item] = (await list()).items;
    await http().delete(`/api/admin/sheet-requests/${item!.id}`).set(superadmin.auth).expect(204);

    expect(await publicStatus(codes[0]!)).toBe("NONE");
    expect((await list()).items).toEqual([]);
    for (const person of [ana, bea]) {
      expect(await notices(person.auth, "ca")).toEqual([
        expect.objectContaining({
          type: "SHEET_DISCARDED",
          work: { code: codes[0], slug: "puccini-missa-0", title: "Missa 0" },
        }),
      ]);
    }
    expect(await state(codes[0]!, ana.auth)).toMatchObject({ requested: false, pending: 0 });
    await ask(codes[0]!, ana.auth).expect(200);
    expect(await publicStatus(codes[0]!)).toBe("PENDING");
  });

  it("descartar una que no existe o ya descartada da REQUEST_NOT_FOUND", async () => {
    const ana = await listener();
    await ask(codes[0]!, ana.auth).expect(200);
    const [item] = (await list()).items;
    const discard = () =>
      http().delete(`/api/admin/sheet-requests/${item!.id}`).set(superadmin.auth);
    await discard().expect(204);
    await discard().expect(404, { code: "REQUEST_NOT_FOUND" });
    await http()
      .delete("/api/admin/sheet-requests/00000000-0000-7000-8000-000000000000")
      .set(superadmin.auth)
      .expect(404, { code: "REQUEST_NOT_FOUND" });
  });

  it("un Oyente o un Admin reciben FORBIDDEN; un visitante, UNAUTHORIZED", async () => {
    const ana = await listener();
    await ask(codes[0]!, ana.auth).expect(200);
    const [item] = (await list()).items;
    const admin = await listener();
    await api.prisma.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });
    for (const auth of [ana.auth, admin.auth]) {
      await http()
        .get("/api/admin/sheet-requests?locale=es")
        .set(auth)
        .expect(403, { code: "FORBIDDEN" });
      await http()
        .delete(`/api/admin/sheet-requests/${item!.id}`)
        .set(auth)
        .expect(403, { code: "FORBIDDEN" });
    }
    await http().get("/api/admin/sheet-requests?locale=es").expect(401, { code: "UNAUTHORIZED" });
    await http().delete(`/api/admin/sheet-requests/${item!.id}`).expect(401);
    expect(await publicStatus(codes[0]!)).toBe("PENDING");
  });

  it("rechaza campos desconocidos en la lista", async () => {
    await http()
      .get("/api/admin/sheet-requests?locale=es&userId=x")
      .set(superadmin.auth)
      .expect(400, { code: "VALIDATION_ERROR" });
  });
});

describe("avisos (/api/users/me/notices)", () => {
  const discarded = async (person: Session, index = 0) => {
    const superadmin = await openSession(api, googleUser({ email: TEST_SUPERADMIN_EMAIL }));
    await ask(codes[index]!, person.auth).expect(200);
    const { body } = await http().get("/api/admin/sheet-requests?locale=es").set(superadmin.auth);
    const item = AdminSheetRequestListSchema.parse(body).items.find(
      (row) => row.work.code === codes[index],
    );
    await http().delete(`/api/admin/sheet-requests/${item!.id}`).set(superadmin.auth).expect(204);
  };

  it("marcar como leído lo quita de la lista", async () => {
    const ana = await listener();
    await discarded(ana);
    const [notice] = await notices(ana.auth);
    await http().post(`/api/users/me/notices/${notice!.id}/read`).set(ana.auth).expect(204);
    expect(await notices(ana.auth)).toEqual([]);
    // Marcarlo otra vez no falla.
    await http().post(`/api/users/me/notices/${notice!.id}/read`).set(ana.auth).expect(204);
  });

  it("el aviso de otra persona da 404 y no cambia", async () => {
    const ana = await listener();
    const bea = await listener();
    await discarded(ana);
    const [notice] = await notices(ana.auth);
    await http()
      .post(`/api/users/me/notices/${notice!.id}/read`)
      .set(bea.auth)
      .expect(404, { code: "NOT_FOUND" });
    expect(await notices(ana.auth)).toHaveLength(1);
    expect(await notices(bea.auth)).toEqual([]);
  });

  it("sin sesión responden UNAUTHORIZED, y un id mal formado, VALIDATION_ERROR", async () => {
    const ana = await listener();
    await http().get("/api/users/me/notices?locale=es").expect(401, { code: "UNAUTHORIZED" });
    await http()
      .post("/api/users/me/notices/00000000-0000-7000-8000-000000000000/read")
      .expect(401);
    await http()
      .post("/api/users/me/notices/123/read")
      .set(ana.auth)
      .expect(400, { code: "VALIDATION_ERROR" });
    await http().get("/api/users/me/notices").set(ana.auth).expect(400);
  });

  it("se borran a los 90 días", async () => {
    const ana = await listener();
    await discarded(ana);
    const service = api.app.get(NoticesService);
    expect(await service.purgeExpired(new Date(Date.now() + 89 * 86_400_000))).toBe(0);
    expect(await service.purgeExpired(new Date(Date.now() + 91 * 86_400_000))).toBe(1);
    expect(await notices(ana.auth)).toEqual([]);
  });
});

describe("la cuenta", () => {
  it("la descarga incluye sus peticiones y sus avisos", async () => {
    const ana = await listener();
    await ask(codes[3]!, ana.auth).expect(200);
    const { body } = await http().get("/api/users/me/export").set(ana.auth).expect(200);
    const data = AccountExportSchema.parse(body);
    expect(data.sheetRequests).toEqual([
      expect.objectContaining({ workCode: codes[3], workTitle: "Misa 3", status: "PENDING" }),
    ]);
    expect(data.notices).toEqual([]);
  });

  it("al borrarla, la ficha que ya nadie quiere sale de la cola; la que otro quiere sigue", async () => {
    const ana = await listener();
    const bea = await listener();
    await ask(codes[0]!, ana.auth).expect(200);
    await ask(codes[1]!, ana.auth).expect(200);
    await ask(codes[1]!, bea.auth).expect(200);
    await http().delete("/api/users/me").set(ana.auth).send({ email: ana.user.email }).expect(204);
    expect(await publicStatus(codes[0]!)).toBe("NONE");
    expect(await publicStatus(codes[1]!)).toBe("PENDING");
    expect(await api.prisma.sheetRequest.count({ where: { userId: ana.id } })).toBe(0);
  });

  it("si el correo no coincide, no se borra nada", async () => {
    const ana = await listener();
    await ask(codes[0]!, ana.auth).expect(200);
    await http()
      .delete("/api/users/me")
      .set(ana.auth)
      .send({ email: "otro@example.test" })
      .expect(400, { code: "ACCOUNT_EMAIL_MISMATCH" });
    expect(await publicStatus(codes[0]!)).toBe("PENDING");
  });
});
