import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { FakeGoogle } from "../support/fake-google.ts";
import { TEST_ENV } from "../support/test-env.ts";
import { E2E_CATALOG } from "./catalog-sample.ts";
import { seedSheets } from "./sheet-sample.ts";

/**
 * API para los tests E2E de la web: la compilada, con un PostgreSQL con solo un catálogo pequeño y
 * un Google falso que deja elegir quién entra. No usa ni la base de datos local ni las claves del .env. Lo arranca
 * Playwright, y Testcontainers borra el contenedor al terminar el proceso.
 */
const [postgres, google] = await Promise.all([
  new PostgreSqlContainer("pgvector/pgvector:pg18").start(),
  FakeGoogle.start(TEST_ENV.GOOGLE_CLIENT_ID, TEST_ENV.GOOGLE_CLIENT_SECRET, { interactive: true }),
]);
Object.assign(process.env, TEST_ENV, google.env(), {
  DATABASE_URL: postgres.getConnectionUri(),
  API_PORT: "3101",
});

const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], {
  env: process.env,
  cwd: new URL("../..", import.meta.url),
});

// Con las rutas en variables, TypeScript no exige que la API esté ya compilada.
const compiled = (path: string) => import(`../../dist/${path}`);
const [
  { validateEnv },
  { PrismaModule },
  { PrismaService },
  { CatalogModule },
  { CatalogImportService },
] = await Promise.all([
  compiled("config/env.js"),
  compiled("prisma/prisma.module.js"),
  compiled("prisma/prisma.service.js"),
  compiled("catalog/catalog.module.js"),
  compiled("catalog/catalog-import.service.js"),
]);

// El catálogo, como hace pnpm catalog:import. Node no admite decoradores: Module() se llama a mano.
class E2eCatalogModule {}
Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, validate: validateEnv }),
    PrismaModule,
    CatalogModule,
  ],
})(E2eCatalogModule);
const catalog = await NestFactory.createApplicationContext(E2eCatalogModule, {
  logger: ["error", "warn"],
});
await catalog.get(CatalogImportService).importCopy(E2E_CATALOG, []);
// Dos fichas publicadas, para los tests de la ficha.
await seedSheets(catalog.get(PrismaService));
await catalog.close();

await compiled("main.js");
