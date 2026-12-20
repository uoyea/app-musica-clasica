import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { SaludSchema } from "@musica/esquemas";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

describe("API con PostgreSQL real", () => {
  let postgres: StartedPostgreSqlContainer;
  let app: INestApplication;
  let prisma: import("../src/prisma/prisma.service.js").PrismaService;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer("pgvector/pgvector:pg16").start();
    process.env.DATABASE_URL = postgres.getConnectionUri();

    const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
    execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], { env: process.env });

    // Se importa después de fijar DATABASE_URL, porque la configuración se valida al cargar.
    const { AppModule } = await import("../src/app.module.js");
    const { PrismaService } = await import("../src/prisma/prisma.service.js");
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
    await postgres?.stop();
  });

  it("las migraciones activan pgvector y pg_trgm", async () => {
    const filas = await prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname IN ('vector', 'pg_trgm') ORDER BY extname`;
    expect(filas.map((fila) => fila.extname)).toEqual(["pg_trgm", "vector"]);
  });

  it("GET /salud responde 200 si la base de datos funciona", async () => {
    const respuesta = await request(app.getHttpServer()).get("/salud").expect(200);
    expect(SaludSchema.parse(respuesta.body)).toEqual({ estado: "ok", baseDeDatos: "ok" });
  });

  it("GET /salud responde 503 si la base de datos se cae", async () => {
    await postgres.stop();
    const respuesta = await request(app.getHttpServer()).get("/salud").expect(503);
    expect(SaludSchema.parse(respuesta.body)).toEqual({ estado: "error", baseDeDatos: "error" });
  });
});
