import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import type { Type } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { FakeGoogle } from "./fake-google.ts";
import { TEST_ENV } from "./test-env.ts";

export interface TestApi {
  app: NestExpressApplication;
  prisma: import("../../src/prisma/prisma.service.js").PrismaService;
  postgres: StartedPostgreSqlContainer;
  google: FakeGoogle;
  close(): Promise<void>;
}

/** Un proveedor sustituido por uno falso: Wikipedia, Wikidata o el modelo de embeddings. */
export interface ProviderOverride {
  provide: unknown;
  useValue: unknown;
}

/**
 * La misma API que arranca main.ts, con un PostgreSQL real y un Google falso. Los proveedores que
 * salen a Internet se pueden sustituir: los tests nunca llaman a Wikipedia ni a Wikidata.
 */
export async function startTestApi(
  extraControllers: Type[] = [],
  overrides: ProviderOverride[] = [],
): Promise<TestApi> {
  const [postgres, google] = await Promise.all([
    new PostgreSqlContainer("pgvector/pgvector:pg18").start(),
    FakeGoogle.start(TEST_ENV.GOOGLE_CLIENT_ID, TEST_ENV.GOOGLE_CLIENT_SECRET),
  ]);
  Object.assign(process.env, TEST_ENV, google.env(), {
    DATABASE_URL: postgres.getConnectionUri(),
  });

  const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
  execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], { env: process.env });

  // Se importa después de fijar las variables, porque la configuración se valida al cargar.
  const { AppModule } = await import("../../src/app.module.js");
  const { configureApp } = await import("../../src/configure-app.js");
  const { PrismaService } = await import("../../src/prisma/prisma.service.js");
  const builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: extraControllers,
  });
  for (const override of overrides) {
    builder.overrideProvider(override.provide).useValue(override.useValue);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();

  return {
    app,
    prisma: app.get(PrismaService),
    postgres,
    google,
    close: async () => {
      await app.close();
      await google.close();
      await postgres.stop();
    },
  };
}
