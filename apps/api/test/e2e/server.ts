import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { FakeGoogle } from "../support/fake-google.ts";
import { TEST_ENV } from "../support/test-env.ts";

/**
 * API para los tests E2E de la web: la compilada, con un PostgreSQL vacío y un Google falso que
 * deja elegir quién entra. No usa ni la base de datos local ni las claves del .env. Lo arranca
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

// Con la ruta en una variable, TypeScript no exige que la API esté ya compilada.
const compiledApi = "../../dist/main.js";
await import(compiledApi);
