import { HealthSchema } from "@music/schemas";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type TestApi, startTestApi } from "./support/test-api.ts";

describe("API con PostgreSQL real", () => {
  let api: TestApi;

  beforeAll(async () => {
    api = await startTestApi();
  });
  afterAll(() => api?.close());

  it("las migraciones activan pgvector y pg_trgm", async () => {
    const rows = await api.prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname IN ('vector', 'pg_trgm') ORDER BY extname`;
    expect(rows.map((row) => row.extname)).toEqual(["pg_trgm", "vector"]);
  });

  it("GET /health responde 200 sin sesión si la base de datos funciona", async () => {
    const response = await request(api.app.getHttpServer()).get("/health").expect(200);
    expect(HealthSchema.parse(response.body)).toEqual({ status: "ok", database: "ok" });
  });

  it("GET /health responde 503 si la base de datos se cae", async () => {
    await api.postgres.stop();
    const response = await request(api.app.getHttpServer()).get("/health").expect(503);
    expect(HealthSchema.parse(response.body)).toEqual({ status: "error", database: "error" });
  });

  it("un fallo interno responde INTERNAL_ERROR sin detalles", async () => {
    await request(api.app.getHttpServer())
      .post("/api/auth/refresh")
      .set("x-csrf-protection", "1")
      .set("Cookie", `refresh_token=${"a".repeat(43)}`)
      .expect(500, { code: "INTERNAL_ERROR" });
  });
});
