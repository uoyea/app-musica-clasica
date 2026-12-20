import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "prisma/config";

// process.loadEnvFile no pisa las variables que ya existen (CI y tests).
const envPath = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // "prisma generate" no necesita conexión, así que la URL puede faltar.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
