import { FakeEmbeddingProvider } from "@music/ai";
import {
  CreatedGeneratorTokenSchema,
  EvaluationContextSchema,
  GeneratorContextSchema,
  GeneratorTokenStatusSchema,
  type Labels,
  RenewedSchema,
  ReservationListSchema,
  type SheetResult,
  SheetResultResponseSchema,
  WorkDetailSchema,
} from "@music/schemas";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CatalogHttpError } from "../src/catalog/polite-http.js";
import { EMBEDDING_PROVIDER } from "../src/embeddings/embeddings.module.js";
import type { RawClaim, WikidataFactsApi } from "../src/generator/wikidata-facts.js";
import { WIKIDATA_FACTS_API } from "../src/generator/work-facts.service.js";
import { LogWriterService } from "../src/logs/log-writer.service.js";
import { WIKIMEDIA_API } from "../src/sources/sources.service.js";
import type { WikimediaApi } from "../src/sources/wikimedia-client.js";
import { googleUser, openSession } from "./support/client.ts";
import { type TestApi, startTestApi } from "./support/test-api.ts";
import { TEST_SUPERADMIN_EMAIL } from "./support/test-env.ts";

type Session = Awaited<ReturnType<typeof openSession>>;
type Auth = Record<string, string>;

/** Wikipedia caída: en estos tests las fuentes ya están guardadas o no responden. */
class DownWikimedia implements WikimediaApi {
  calls = 0;
  #fail(): never {
    this.calls++;
    throw new CatalogHttpError("es.wikipedia.org respondió 503", 503);
  }
  getEntities = async () => this.#fail();
  getArticle = async () => this.#fail();
  searchArticles = async () => this.#fail();
}

/** Wikidata falsa: los datos básicos de cada obra, en memoria. */
class FakeWikidata implements WikidataFactsApi {
  claims = new Map<string, Record<string, RawClaim[]>>();
  labels = new Map<string, Labels>();
  calls = 0;
  down = false;

  async getClaims(id: string) {
    this.calls++;
    if (this.down) throw new CatalogHttpError("www.wikidata.org respondió 503", 503);
    return this.claims.get(id) ?? null;
  }

  async getLabels(ids: readonly string[]) {
    this.calls++;
    return new Map(ids.flatMap((id) => (this.labels.has(id) ? [[id, this.labels.get(id)!]] : [])));
  }
}

const snak = (datavalue: unknown) => ({ snaktype: "value", datavalue });
const claim = (datavalue: unknown, qualifiers?: RawClaim["qualifiers"]): RawClaim => ({
  mainsnak: snak(datavalue),
  rank: "normal",
  ...(qualifiers ? { qualifiers } : {}),
});

let api: TestApi;
const http = () => request(api.app.getHttpServer());
const wikidata = new FakeWikidata();
const wikimedia = new DownWikimedia();
const embeddings = new FakeEmbeddingProvider();

let superadmin: Session;
let composerId: string;
let otherComposerId: string;
let counter = 0;

beforeAll(async () => {
  api = await startTestApi(
    [],
    [
      { provide: WIKIDATA_FACTS_API, useValue: wikidata },
      { provide: WIKIMEDIA_API, useValue: wikimedia },
      { provide: EMBEDDING_PROVIDER, useValue: embeddings },
    ],
  );
  superadmin = await openSession(api, googleUser({ email: TEST_SUPERADMIN_EMAIL }));
  const composer = (shortCode: string, name: string) =>
    api.prisma.composer.create({
      data: { shortCode, openOpusId: shortCode, name, nameEs: name, nameCa: name },
    });
  composerId = (await composer("cmpb1", "Ludwig van Beethoven")).id;
  otherComposerId = (await composer("cmpb2", "Johannes Brahms")).id;
});
afterAll(async () => {
  if (api === undefined) return;
  await clean();
  await api.close();
});
beforeEach(async () => {
  await clean();
  wikidata.claims.clear();
  wikidata.labels.clear();
  wikidata.calls = 0;
  wikidata.down = false;
  wikimedia.calls = 0;
});

/** Lo que crean estos tests, en orden para no romper las claves ajenas. */
async function clean() {
  await api.prisma.$executeRaw`
    TRUNCATE generator_tokens, translations, content_fragments, generated_contents, work_facts,
             movements, notices, sheet_requests, generation_items, source_fragments,
             source_documents`;
  await api.prisma.work.deleteMany();
}

async function createWork(
  data: {
    title?: string;
    wikidataId?: string | null;
    composer?: string;
    withSources?: boolean;
  } = {},
) {
  counter++;
  const title = data.title ?? `Sinfonía n.º 5 (${counter})`;
  return api.prisma.work.create({
    data: {
      composerId: data.composer ?? composerId,
      shortCode: `g${String(counter).padStart(4, "0")}`,
      openOpusId: `go${counter}`,
      wikidataId: data.wikidataId === undefined ? `Q9${counter}` : data.wikidataId,
      title,
      titleEs: title,
      titleEsSource: "ORIGINAL",
      titleCa: title.replace("Sinfonía", "Simfonia"),
      titleCaSource: "RULES",
      ...(data.withSources === false ? {} : { sourcesStatus: "OWN_ARTICLE" as const }),
    },
  });
}

/** Un documento con sus fragmentos, ya troceado: así el contexto no sale a Wikipedia. */
async function addDocument(
  owner: { workId: string } | { composerId: string },
  type: "WIKIPEDIA" | "BOOK",
  texts: string[],
): Promise<string[]> {
  counter++;
  const document = await api.prisma.sourceDocument.create({
    data: {
      type,
      language: "es",
      title: `Documento ${counter}`,
      url: `https://es.wikipedia.org/wiki/Documento_${counter}`,
      revisionId: String(counter),
      license: type === "BOOK" ? "PD" : "CC BY-SA 4.0",
      ...(type === "BOOK" ? { author: "Autor", year: 1900 } : {}),
      ...owner,
    },
  });
  const vector = `[${(await embeddings.embedQuery("x")).join(",")}]`;
  const ids: string[] = [];
  for (const [position, text] of texts.entries()) {
    const [row] = await api.prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO source_fragments (document_id, section, position, text, embedding, embedding_model)
      VALUES (${document.id}::uuid, 'Introducción', ${position}, ${text}, ${vector}::vector,
              ${embeddings.model})
      RETURNING id`;
    ids.push(row!.id);
  }
  return ids;
}

async function enqueue(
  workId: string,
  origin: "BATCH" | "REQUEST" | "REGENERATION" = "REQUEST",
  data: { status?: "PENDING" | "FAILED" | "DONE" | "DISCARDED"; people?: string[] } = {},
) {
  const item = await api.prisma.generationItem.create({
    data: { origin, subjectType: "WORK", subjectId: workId, status: data.status ?? "PENDING" },
  });
  for (const userId of data.people ?? []) {
    await api.prisma.sheetRequest.create({ data: { itemId: item.id, userId } });
  }
  return item;
}

async function createToken(): Promise<Auth> {
  const response = await http().post("/api/admin/generator-token").set(superadmin.auth).expect(201);
  return { Authorization: `Bearer ${CreatedGeneratorTokenSchema.parse(response.body).token}` };
}

const reserve = (token: Auth, max = 10) =>
  http().post("/api/generator/reservations").set(token).send({ max });
const reserved = async (token: Auth, max = 10) =>
  ReservationListSchema.parse((await reserve(token, max).expect(200)).body).items;
const context = (token: Auth, id: string) =>
  http().get(`/api/generator/reservations/${id}/context`).set(token);
const deliver = (token: Auth, id: string, result: unknown) =>
  http()
    .post(`/api/generator/reservations/${id}/result`)
    .set(token)
    .send(result as object);
const workStatus = async (code: string) =>
  WorkDetailSchema.parse((await http().get(`/api/works/${code}?locale=es`).expect(200)).body);
const listener = () => openSession(api, googleUser());

describe("token del generador (F-22)", () => {
  it("exige la sesión del SuperAdmin: sin sesión 401, un Oyente o un Admin 403", async () => {
    const ana = await listener();
    const admin = await listener();
    await api.prisma.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });
    for (const method of ["get", "post", "delete"] as const) {
      await http()[method]("/api/admin/generator-token").expect(401, { code: "UNAUTHORIZED" });
      await http()[method]("/api/admin/generator-token").set(ana.auth).expect(403);
      await http()[method]("/api/admin/generator-token").set(admin.auth).expect(403);
    }
    expect(await api.prisma.generatorToken.count()).toBe(0);
  });

  it("se ve una sola vez, se guarda solo su hash y crear otro anula el anterior", async () => {
    const status = async () =>
      GeneratorTokenStatusSchema.parse(
        (await http().get("/api/admin/generator-token").set(superadmin.auth).expect(200)).body,
      );
    expect(await status()).toEqual({ active: null });

    const response = await http()
      .post("/api/admin/generator-token")
      .set(superadmin.auth)
      .expect(201);
    expect(response.headers["cache-control"]).toBe("no-store");
    const { token, expiresAt } = CreatedGeneratorTokenSchema.parse(response.body);
    expect(token).toMatch(/^gen_[\w-]{43}$/);
    const days = (Date.parse(expiresAt) - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(89.9);
    expect(days).toBeLessThanOrEqual(90);

    const active = await status();
    expect(active.active).toMatchObject({ expiresAt, lastUsedAt: null });
    expect(JSON.stringify(active)).not.toContain(token);
    const stored = await api.prisma.generatorToken.findMany();
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(stored[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);

    const first = { Authorization: `Bearer ${token}` };
    await reserve(first).expect(200);
    expect((await status()).active?.lastUsedAt).not.toBeNull();

    const second = await createToken();
    await reserve(first).expect(401, { code: "UNAUTHORIZED" });
    await reserve(second).expect(200);
    expect(await api.prisma.generatorToken.count({ where: { revokedAt: null } })).toBe(1);
  });

  it("revocado, caducado, inventado o de alguien que ya no es SuperAdmin, no vale", async () => {
    const token = await createToken();
    await reserve(token).expect(200);
    await http().delete("/api/admin/generator-token").set(superadmin.auth).expect(204);
    await reserve(token).expect(401);
    // Revocar sin token activo no falla.
    await http().delete("/api/admin/generator-token").set(superadmin.auth).expect(204);

    const expired = await createToken();
    await api.prisma.generatorToken.updateMany({
      where: { revokedAt: null },
      data: { createdAt: new Date(Date.now() - 2000), expiresAt: new Date(Date.now() - 1000) },
    });
    await reserve(expired).expect(401);

    await reserve({ Authorization: `Bearer gen_${"a".repeat(43)}` }).expect(401);
    await reserve({ Authorization: "Bearer otra-cosa" }).expect(401);
    await reserve({}).expect(401);

    const former = await openSession(api, googleUser({ email: "antes@example.test" }));
    await api.prisma.$executeRaw`TRUNCATE generator_tokens`;
    await api.prisma.generatorToken.create({
      data: {
        tokenHash: "0".repeat(64),
        createdById: former.id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const valid = await createToken();
    await api.prisma.generatorToken.updateMany({
      where: { revokedAt: null },
      data: { createdById: former.id },
    });
    await reserve(valid).expect(401);
  });

  it("solo vale en el generador, y la sesión de un usuario no vale en el generador", async () => {
    const token = await createToken();
    await http().get("/api/admin/sheet-requests?locale=es").set(token).expect(401);
    await http().get("/api/admin/generator-token").set(token).expect(401);
    await http().get("/api/users/me").set(token).expect(401);
    await reserve(superadmin.auth).expect(401);
  });

  it("crear y revocar quedan en los logs, sin el token", async () => {
    const response = await http()
      .post("/api/admin/generator-token")
      .set(superadmin.auth)
      .expect(201);
    const { token } = CreatedGeneratorTokenSchema.parse(response.body);
    await http().delete("/api/admin/generator-token").set(superadmin.auth).expect(204);
    await api.app.get(LogWriterService).flush();
    const logs = await api.prisma.appLog.findMany({
      where: { context: "GeneratorTokenService" },
    });
    expect(logs.map((log) => (log.meta as { event?: string }).event)).toEqual(
      expect.arrayContaining(["GENERATOR_TOKEN_CREATED", "GENERATOR_TOKEN_REVOKED"]),
    );
    expect(JSON.stringify(await api.prisma.appLog.findMany())).not.toContain(token);
  });
});

describe("reservas (F-22)", () => {
  let token: Auth;
  beforeEach(async () => {
    token = await createToken();
  });

  it("valida la petición", async () => {
    await reserve(token, 0).expect(400, { code: "VALIDATION_ERROR" });
    await reserve(token, 11).expect(400);
    await http()
      .post("/api/generator/reservations")
      .set(token)
      .send({ max: 1, extra: true })
      .expect(400);
    await context(token, "no-es-un-id").expect(400);
  });

  it("sigue el orden de la cola: regenerar, peticiones por personas y antigüedad, lotes", async () => {
    const [ana, bea, eva] = [await listener(), await listener(), await listener()];
    const batch = await createWork();
    const older = await createWork();
    const popular = await createWork();
    const regeneration = await createWork();
    await enqueue(batch.id, "BATCH");
    await enqueue(older.id, "REQUEST", { people: [ana.id] });
    await enqueue(popular.id, "REQUEST", { people: [ana.id, bea.id, eva.id] });
    await enqueue(regeneration.id, "REGENERATION");
    // Lo que ya terminó, falló o se descartó no se reserva.
    for (const status of ["DONE", "FAILED", "DISCARDED"] as const) {
      await enqueue((await createWork()).id, "REQUEST", { status });
    }

    const items = await reserved(token);
    expect(items.map((item) => item.subject.code)).toEqual([
      regeneration.shortCode,
      popular.shortCode,
      older.shortCode,
      batch.shortCode,
    ]);
    expect(new Set(items.map((item) => item.id)).size).toBe(4);
    expect(await reserved(token)).toEqual([]);
  });

  it("no da a otro lo ya reservado, respeta el máximo y a la vez no reparte dos veces", async () => {
    for (let index = 0; index < 6; index++) await enqueue((await createWork()).id);
    expect(await reserved(token, 2)).toHaveLength(2);
    const [first, second] = await Promise.all([reserved(token, 3), reserved(token, 3)]);
    const codes = [...first!, ...second!].map((item) => item.subject.code);
    expect(codes).toHaveLength(4);
    expect(new Set(codes).size).toBe(4);
  });

  it("una reserva caducada vuelve a la cola con otro id; la vieja ya no vale", async () => {
    await enqueue((await createWork()).id);
    const [old] = await reserved(token);
    await api.prisma.generationItem.updateMany({
      data: { reservedUntil: new Date(Date.now() - 1000) },
    });
    await http()
      .post(`/api/generator/reservations/${old!.id}/renew`)
      .set(token)
      .expect(409, { code: "RESERVATION_EXPIRED" });
    await context(token, old!.id).expect(409, { code: "RESERVATION_EXPIRED" });

    const [again] = await reserved(token);
    expect(again!.subject.code).toBe(old!.subject.code);
    expect(again!.id).not.toBe(old!.id);
    await deliver(token, old!.id, { outcome: "FAILED", reason: "x" }).expect(409);
  });

  it("renovar alarga la reserva; liberar la devuelve a la cola y repetirlo no cambia nada", async () => {
    const item = await enqueue((await createWork()).id);
    const [reservation] = await reserved(token);
    await api.prisma.generationItem.update({
      where: { id: item.id },
      data: { reservedUntil: new Date(Date.now() + 60_000) },
    });
    const renewed = RenewedSchema.parse(
      (
        await http()
          .post(`/api/generator/reservations/${reservation!.id}/renew`)
          .set(token)
          .expect(200)
      ).body,
    );
    expect(Date.parse(renewed.reservedUntil) - Date.now()).toBeGreaterThan(9 * 60 * 1000);

    await http().delete(`/api/generator/reservations/${reservation!.id}`).set(token).expect(204);
    expect(
      await api.prisma.generationItem.findUniqueOrThrow({ where: { id: item.id } }),
    ).toMatchObject({ status: "PENDING", reservationId: null, reservedUntil: null });
    await http().delete(`/api/generator/reservations/${reservation!.id}`).set(token).expect(204);
    expect(await reserved(token)).toHaveLength(1);
  });
});

describe("contexto de la obra (F-03)", () => {
  let token: Auth;
  beforeEach(async () => {
    token = await createToken();
  });

  it("busca los datos básicos una vez y da los fragmentos de la obra y de su compositor", async () => {
    const work = await createWork({ wikidataId: "Q188709" });
    await addDocument({ workId: work.id }, "WIKIPEDIA", ["Se estrenó en Viena en 1808."]);
    await addDocument({ composerId }, "WIKIPEDIA", ["Beethoven nació en Bonn."]);
    const other = await createWork({ composer: otherComposerId });
    await addDocument({ workId: other.id }, "WIKIPEDIA", ["Otra obra."]);
    wikidata.claims.set("Q188709", {
      P571: [claim({ value: { time: "+1808-00-00T00:00:00Z", precision: 9 } })],
      P826: [claim({ value: { id: "Q309994" } })],
      P527: [claim({ value: { id: "Q100" } }, { P1545: [snak({ value: "1" })] })],
    });
    wikidata.labels.set("Q309994", { es: "do menor", ca: "do menor" });
    wikidata.labels.set("Q100", { es: "Allegro con brio" });
    await enqueue(work.id);
    const [reservation] = await reserved(token);

    const response = await context(token, reservation!.id).expect(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    const result = GeneratorContextSchema.parse(response.body);
    expect(result.work).toMatchObject({ code: work.shortCode, title: work.title });
    expect(result.work.composer).toEqual({
      name: "Ludwig van Beethoven",
      birthYear: null,
      deathYear: null,
    });
    expect(result.sourcesStatus).toBe("OWN_ARTICLE");
    // Una petición es siempre de ficha normal (F-22).
    expect(result.depth).toBe("STANDARD");
    const url = "https://www.wikidata.org/wiki/Q188709";
    expect(result.facts).toEqual([
      { value: { kind: "YEAR", from: 1808, to: null }, sourceUrl: url },
      {
        value: {
          kind: "KEY",
          item: { qid: "Q309994", labels: { es: "do menor", ca: "do menor" } },
        },
        sourceUrl: url,
      },
    ]);
    expect(result.movements).toEqual([
      { position: 1, title: { es: "Allegro con brio" }, sourceUrl: url },
    ]);
    // Cada apartado de «La obra» y «Cómo es» hace su búsqueda (fichas extensas).
    const texts = result.fragments.origin.map((fragment) => fragment.text).sort();
    expect(texts).toEqual(["Beethoven nació en Bonn.", "Se estrenó en Viena en 1808."]);
    expect(result.fragments.premiere).toHaveLength(2);
    expect(result.fragments.legacy).toHaveLength(2);
    expect(result.fragments.form).toHaveLength(2);

    const calls = wikidata.calls;
    await context(token, reservation!.id).expect(200);
    expect(wikidata.calls).toBe(calls);
    expect(wikimedia.calls).toBe(0);
  });

  it("sin fuentes, la obra vuelve a la cola y responde SOURCES_UNAVAILABLE", async () => {
    const work = await createWork({ withSources: false });
    const item = await enqueue(work.id);
    const [reservation] = await reserved(token);
    await context(token, reservation!.id).expect(503, { code: "SOURCES_UNAVAILABLE" });
    expect(
      await api.prisma.generationItem.findUniqueOrThrow({ where: { id: item.id } }),
    ).toMatchObject({ status: "PENDING", reservationId: null });

    // Con Wikipedia ya guardada, también si cae Wikidata.
    await api.prisma.work.update({
      where: { id: work.id },
      data: { sourcesStatus: "OWN_ARTICLE" },
    });
    wikidata.down = true;
    const [again] = await reserved(token);
    await context(token, again!.id).expect(503, { code: "SOURCES_UNAVAILABLE" });
    expect(await api.prisma.work.findUniqueOrThrow({ where: { id: work.id } })).toMatchObject({
      factsFetchedAt: null,
    });
  });
});

describe("contexto para evaluar los modelos (F-22)", () => {
  let token: Auth;
  beforeEach(async () => {
    token = await createToken();
  });
  const evaluation = (auth: Auth, wikidataId: string) =>
    http().get(`/api/generator/works/${wikidataId}/context`).set(auth);

  it("exige el token del generador: sin él o con una sesión de usuario, 401 sin preparar nada", async () => {
    await createWork({ wikidataId: "Q12016" });
    await http().get("/api/generator/works/Q12016/context").expect(401);
    await evaluation(superadmin.auth, "Q12016").expect(401);
    await evaluation({ Authorization: "Bearer gen_inventado" }, "Q12016").expect(401);
    expect(wikidata.calls).toBe(0);
  });

  it("da el contexto de ficha normal sin reservar ni tocar la cola", async () => {
    const work = await createWork({ wikidataId: "Q12016" });
    await addDocument({ workId: work.id }, "WIKIPEDIA", ["Se publicaron en 1725."]);
    wikidata.claims.set("Q12016", {
      P571: [claim({ value: { time: "+1725-00-00T00:00:00Z", precision: 9 } })],
    });
    const item = await enqueue(work.id);

    const response = await evaluation(token, "Q12016").expect(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    const result = EvaluationContextSchema.parse(response.body);
    expect(response.body).not.toHaveProperty("reservationId");
    expect(result.depth).toBe("STANDARD");
    expect(result.work).toMatchObject({ code: work.shortCode, title: work.title });
    expect(result.facts).toEqual([
      {
        value: { kind: "YEAR", from: 1725, to: null },
        sourceUrl: "https://www.wikidata.org/wiki/Q12016",
      },
    ]);
    expect(result.fragments.origin.map((fragment) => fragment.text)).toEqual([
      "Se publicaron en 1725.",
    ]);
    // La petición sigue en la cola, sin reservar.
    expect(
      await api.prisma.generationItem.findUniqueOrThrow({ where: { id: item.id } }),
    ).toMatchObject({ status: "PENDING", reservationId: null, reservedUntil: null });
    expect(await reserved(token)).toHaveLength(1);
  });

  it("una obra que no está en el catálogo da WORK_NOT_FOUND; un id mal escrito, VALIDATION_ERROR", async () => {
    await evaluation(token, "Q999999").expect(404, { code: "WORK_NOT_FOUND" });
    await evaluation(token, "P571").expect(400);
    expect((await evaluation(token, "q1").expect(400)).body).toMatchObject({
      code: "VALIDATION_ERROR",
    });
  });

  it("si las fuentes no responden, SOURCES_UNAVAILABLE y la cola no cambia", async () => {
    const work = await createWork({ wikidataId: "Q11985", withSources: false });
    const item = await enqueue(work.id);
    await evaluation(token, "Q11985").expect(503, { code: "SOURCES_UNAVAILABLE" });
    expect(
      await api.prisma.generationItem.findUniqueOrThrow({ where: { id: item.id } }),
    ).toMatchObject({ status: "PENDING", reservationId: null });
  });
});

describe("entrega de la ficha (F-03 y F-22)", () => {
  let token: Auth;
  beforeEach(async () => {
    token = await createToken();
  });

  /** Una obra pedida y reservada, con fragmentos propios, de su compositor y de otra obra. */
  async function reservedWork(people: string[] = []) {
    const work = await createWork({ wikidataId: null });
    const [premiere, duration] = await addDocument({ workId: work.id }, "WIKIPEDIA", [
      "Se estrenó el 22 de diciembre de 1808 en el Theater an der Wien.",
      "Su interpretación dura unos 33 minutos.",
    ]);
    const [book] = await addDocument({ composerId }, "BOOK", ["La obra tiene 4 movimientos."]);
    const other = await createWork({ composer: otherComposerId });
    const [foreign] = await addDocument({ workId: other.id }, "WIKIPEDIA", ["Se estrenó en 1808."]);
    const item = await enqueue(work.id, "REQUEST", { people });
    const [reservation] = await reserved(token);
    return {
      work,
      item,
      reservation: reservation!.id,
      ids: { premiere: premiere!, duration: duration!, book: book!, foreign: foreign! },
    };
  }

  const models = { writer: "gemma4:12b", reviewer: "ministral-3:14b", translator: "gemma4:12b" };

  function sheet(ids: Awaited<ReturnType<typeof reservedWork>>["ids"]): SheetResult {
    const c = (text: string, fragmentIds: string[]) => ({ text, fragmentIds });
    return {
      outcome: "DONE",
      models,
      promptVersion: "2026-12-30",
      es: {
        about: {
          parts: [
            {
              part: "ORIGIN",
              paragraphs: [
                { claims: [c("Se estrenó en 1808 en Viena.", [ids.premiere])] },
                {
                  claims: [
                    c("Se estrenó en 1805.", [ids.premiere]),
                    c("Se estrenó en 1808, según otra fuente.", [ids.foreign]),
                  ],
                },
              ],
              deeper: [],
            },
            {
              // Copia 8 palabras seguidas de su fragmento: el apartado se queda vacío y no sale.
              part: "LEGACY",
              paragraphs: [
                { claims: [c("Se estrenó el 22 de diciembre de 1808 en Viena.", [ids.premiere])] },
              ],
              deeper: [],
            },
          ],
        },
        overview: {
          paragraphs: [
            {
              claims: [
                c("Su forma sigue el modelo clásico.", [ids.premiere]),
                c("Tiene 4 movimientos.", [ids.book]),
              ],
            },
          ],
          deeper: [],
        },
        analysis: null,
        facts: [
          {
            kind: "DURATION",
            value: "33 minutos",
            fragmentId: ids.duration,
            quote: "dura unos 33 minutos",
          },
        ],
      },
      ca: {
        about: {
          parts: [
            {
              part: "ORIGIN",
              paragraphs: [
                { claims: [c("Es va estrenar el 1808 a Viena.", [ids.premiere])] },
                {
                  claims: [
                    c("Es va estrenar el 1805.", [ids.premiere]),
                    c("Es va estrenar el 1808, segons una altra font.", [ids.foreign]),
                  ],
                },
              ],
              deeper: [],
            },
            {
              part: "LEGACY",
              paragraphs: [
                {
                  claims: [c("Es va estrenar el 22 de desembre de 1808 a Viena.", [ids.premiere])],
                },
              ],
              deeper: [],
            },
          ],
        },
        overview: {
          paragraphs: [
            {
              claims: [
                c("La seva forma segueix el model clàssic.", [ids.premiere]),
                c("Té 4 moviments.", [ids.book]),
              ],
            },
          ],
          deeper: [],
        },
        analysis: null,
        facts: [{ kind: "DURATION", value: "33 minuts" }],
      },
    };
  }

  it("quita lo que no pasa, publica sin revisar, guarda fuentes y modelos y avisa", async () => {
    const [ana, bea] = [await listener(), await listener()];
    const { work, item, reservation, ids } = await reservedWork([ana.id, bea.id]);

    const response = await deliver(token, reservation, sheet(ids)).expect(200);
    expect(SheetResultResponseSchema.parse(response.body)).toEqual({
      status: "PUBLISHED",
      alreadyDelivered: false,
      // 1805 no está en su fragmento, el de otra obra no vale, una cifra no se apoya solo en un
      // libro y la de «Legado» copia su fragmento.
      discardedClaims: 4,
      discardedFacts: 0,
      translationKept: true,
    });

    const contents = await api.prisma.generatedContent.findMany({
      include: { fragments: true, translations: true },
      orderBy: { section: "asc" },
    });
    expect(contents.map((content) => content.section)).toEqual(["ABOUT", "FORM_OVERVIEW"]);
    expect(contents[1]).toMatchObject({
      status: "UNREVIEWED",
      content: {
        paragraphs: [{ claims: [{ text: "Su forma sigue el modelo clásico." }] }],
        deeper: [],
      },
    });
    expect(contents[1]!.translations).toMatchObject([
      {
        content: {
          paragraphs: [{ claims: [{ text: "La seva forma segueix el model clàssic." }] }],
        },
      },
    ]);
    expect(contents[0]).toMatchObject({
      subjectType: "WORK",
      subjectId: work.id,
      section: "ABOUT",
      status: "UNREVIEWED",
      models,
      promptVersion: "2026-12-30",
      content: {
        parts: [
          {
            part: "ORIGIN",
            paragraphs: [{ claims: [{ text: "Se estrenó en 1808 en Viena." }] }],
            deeper: [],
          },
        ],
      },
    });
    expect(contents[0]!.fragments.map((row) => row.fragmentId)).toEqual([ids.premiere]);
    expect(contents[0]!.translations).toMatchObject([
      {
        locale: "ca",
        model: "gemma4:12b",
        content: {
          parts: [
            {
              part: "ORIGIN",
              paragraphs: [{ claims: [{ text: "Es va estrenar el 1808 a Viena." }] }],
            },
          ],
        },
      },
    ]);
    expect(await api.prisma.workFact.findMany({ where: { workId: work.id } })).toMatchObject([
      {
        kind: "DURATION",
        source: "WIKIPEDIA_AI",
        fragmentId: ids.duration,
        value: { text: { es: "33 minutos", ca: "33 minuts" }, quote: "dura unos 33 minutos" },
      },
    ]);
    expect(
      await api.prisma.generationItem.findUniqueOrThrow({ where: { id: item.id } }),
    ).toMatchObject({ status: "DONE" });
    const notices = await api.prisma.notice.findMany({ where: { workId: work.id } });
    expect(notices.map((notice) => [notice.userId, notice.type]).sort()).toEqual(
      [
        [ana.id, "SHEET_READY"],
        [bea.id, "SHEET_READY"],
      ].sort(),
    );
    expect(await workStatus(work.shortCode)).toMatchObject({
      sheetStatus: "READY",
      hasSheet: true,
    });
  });

  it("entregarla otra vez responde bien y no duplica nada", async () => {
    const ana = await listener();
    const { reservation, ids } = await reservedWork([ana.id]);
    await deliver(token, reservation, sheet(ids)).expect(200);
    const again = await deliver(token, reservation, sheet(ids)).expect(200);
    expect(SheetResultResponseSchema.parse(again.body)).toEqual({
      status: "PUBLISHED",
      alreadyDelivered: true,
      discardedClaims: 0,
      discardedFacts: 0,
      translationKept: true,
    });
    expect(await api.prisma.generatedContent.count()).toBe(2);
    expect(await api.prisma.translation.count()).toBe(2);
    expect(await api.prisma.notice.count()).toBe(1);
  });

  it("una traducción que cambia una cifra o pierde una sección se descarta; el castellano se guarda", async () => {
    const { reservation, ids } = await reservedWork();
    const result = sheet(ids) as Extract<SheetResult, { outcome: "DONE" }>;
    result.ca!.about!.parts[0]!.paragraphs[0]!.claims[0]!.text = "Es va estrenar el 1809 a Viena.";
    const response = await deliver(token, reservation, result).expect(200);
    expect(SheetResultResponseSchema.parse(response.body)).toMatchObject({
      status: "PUBLISHED",
      translationKept: false,
    });
    expect(await api.prisma.generatedContent.count()).toBe(2);
    expect(await api.prisma.translation.count()).toBe(0);
    const fact = await api.prisma.workFact.findFirstOrThrow();
    expect(fact.value).toEqual({ text: { es: "33 minutos" }, quote: "dura unos 33 minutos" });
  });

  it("un dato que ya tiene fuente verificada no lo cambia la IA", async () => {
    const { work, reservation, ids } = await reservedWork();
    await api.prisma.workFact.create({
      data: {
        workId: work.id,
        kind: "DURATION",
        value: { kind: "DURATION", minutes: 31 },
        source: "WIKIDATA",
        sourceUrl: "https://www.wikidata.org/wiki/Q1",
      },
    });
    const response = await deliver(token, reservation, sheet(ids)).expect(200);
    expect(SheetResultResponseSchema.parse(response.body)).toMatchObject({ discardedFacts: 1 });
    expect(await api.prisma.workFact.findFirstOrThrow()).toMatchObject({
      source: "WIKIDATA",
      value: { minutes: 31 },
    });
  });

  it("sin ninguna afirmación válida, queda fallida; para el público sigue «Pendiente»", async () => {
    const ana = await listener();
    const { work, item, reservation, ids } = await reservedWork([ana.id]);
    const result = sheet(ids) as Extract<SheetResult, { outcome: "DONE" }>;
    result.es.about!.parts[0]!.paragraphs[0]!.claims[0]!.text = "Se estrenó en 1806 en Viena.";
    result.es.overview = null;
    result.ca = null;
    const response = await deliver(token, reservation, result).expect(200);
    expect(SheetResultResponseSchema.parse(response.body)).toMatchObject({
      status: "FAILED",
      alreadyDelivered: false,
    });
    expect(
      await api.prisma.generationItem.findUniqueOrThrow({ where: { id: item.id } }),
    ).toMatchObject({ status: "FAILED", failureReason: "NO_VALID_CLAIMS" });
    expect(await api.prisma.generatedContent.count()).toBe(0);
    expect(await api.prisma.notice.count()).toBe(0);
    expect(await workStatus(work.shortCode)).toMatchObject({
      sheetStatus: "PENDING",
      hasSheet: false,
    });
  });

  it("el generador puede marcarla como fallida, con su motivo", async () => {
    const { item, reservation } = await reservedWork();
    const response = await deliver(token, reservation, {
      outcome: "FAILED",
      reason: "El modelo no responde",
    }).expect(200);
    expect(SheetResultResponseSchema.parse(response.body)).toMatchObject({ status: "FAILED" });
    expect(
      await api.prisma.generationItem.findUniqueOrThrow({ where: { id: item.id } }),
    ).toMatchObject({ status: "FAILED", failureReason: "El modelo no responde" });
    const again = await deliver(token, reservation, { outcome: "FAILED", reason: "x" }).expect(200);
    expect(SheetResultResponseSchema.parse(again.body)).toMatchObject({
      status: "FAILED",
      alreadyDelivered: true,
    });
  });

  it("valida la entrega: campos desconocidos, esquema y tamaño", async () => {
    const { reservation, ids } = await reservedWork();
    await deliver(token, reservation, { ...sheet(ids), extra: 1 }).expect(400);
    await deliver(token, reservation, { outcome: "DONE" }).expect(400);
    // Una petición es de ficha normal: no puede traer «Forma y análisis».
    const full = sheet(ids) as Extract<SheetResult, { outcome: "DONE" }>;
    full.es.analysis = {
      movements: [
        {
          title: "Allegro con brio",
          paragraph: { claims: [{ text: "Abre con fuerza.", fragmentIds: [ids.premiere] }] },
        },
      ],
      deeper: [],
    };
    full.ca = null;
    await deliver(token, reservation, full).expect(400, { code: "VALIDATION_ERROR" });
    // Pasa del límite normal de 100 KB pero no del de 1 MB: llega al esquema, que lo rechaza.
    const big = { outcome: "FAILED", reason: "x".repeat(200_000) };
    await deliver(token, reservation, big).expect(400, { code: "VALIDATION_ERROR" });
    await deliver(token, reservation, { outcome: "FAILED", reason: "x".repeat(1_100_000) }).expect(
      413,
    );
    // Fuera del generador sigue el límite normal.
    await http()
      .post("/api/logs/client")
      .send({ reason: "x".repeat(200_000) })
      .expect(413);
    expect(await api.prisma.generatedContent.count()).toBe(0);
  });
});

describe("reintentar una petición fallida (F-22)", () => {
  const retry = (id: string, auth: Auth = superadmin.auth) =>
    http().post(`/api/admin/sheet-requests/${id}/retry`).set(auth);

  it("exige ser SuperAdmin", async () => {
    const item = await enqueue((await createWork()).id, "REQUEST", { status: "FAILED" });
    const ana = await listener();
    const admin = await listener();
    await api.prisma.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });
    await http().post(`/api/admin/sheet-requests/${item.id}/retry`).expect(401);
    await retry(item.id, ana.auth).expect(403);
    await retry(item.id, admin.auth).expect(403);
    expect(
      await api.prisma.generationItem.findUniqueOrThrow({ where: { id: item.id } }),
    ).toMatchObject({ status: "FAILED" });
  });

  it("la devuelve a la cola; una que no ha fallado da REQUEST_NOT_FOUND", async () => {
    const failed = await enqueue((await createWork()).id, "REQUEST", { status: "FAILED" });
    await api.prisma.generationItem.update({
      where: { id: failed.id },
      data: { failureReason: "NO_VALID_CLAIMS" },
    });
    await retry(failed.id).expect(204);
    expect(
      await api.prisma.generationItem.findUniqueOrThrow({ where: { id: failed.id } }),
    ).toMatchObject({ status: "PENDING", failureReason: null });
    await retry(failed.id).expect(404, { code: "REQUEST_NOT_FOUND" });
    await retry("not-an-id").expect(400);
  });
});
