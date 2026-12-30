import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["src/**/*.test.ts"] } },
      {
        test: {
          name: "integration",
          include: ["test/**/*.test.ts"],
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
      // Con el modelo real: solo con `pnpm test:embeddings`, después de `pnpm models:fetch`.
      {
        test: {
          name: "embeddings",
          include: ["test-embeddings/**/*.test.ts"],
          testTimeout: 120_000,
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/generated/**", "src/**/*.test.ts"],
      reporter: ["text"],
      // Mínimo del 80 % en los servicios, sumando unitarios e integración (ADR 0003).
      // El resto se mide, pero no bloquea.
      thresholds: { "src/**/*.service.ts": { lines: 80, statements: 80, functions: 80 } },
    },
  },
});
