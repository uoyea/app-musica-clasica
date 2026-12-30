import { defineConfig, devices } from "@playwright/test";

// Puertos propios, para no chocar con "pnpm dev".
const BASE_URL = "http://localhost:3100";
const API_URL = "http://localhost:3101";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: BASE_URL, locale: "es-ES", trace: "on-first-retry" },
  projects: [
    { name: "android", use: devices["Pixel 7"] },
    { name: "iphone", use: devices["iPhone 15"] },
    { name: "desktop", use: devices["Desktop Chrome"] },
  ],
  webServer: [
    {
      // API real con su propio PostgreSQL y un Google falso. Necesita Docker.
      command: "pnpm --filter api start:e2e",
      url: `${API_URL}/health`,
      timeout: 180_000,
    },
    {
      // Se prueba la versión de producción: el service worker no se registra en desarrollo.
      command: "pnpm exec next build && pnpm exec next start --port 3100",
      url: `${BASE_URL}/es`,
      timeout: 180_000,
      env: {
        API_URL,
        SITE_URL: BASE_URL,
        LEGAL_OWNER_NAME: "Responsable de prueba",
        LEGAL_CONTACT_EMAIL: "contacto@example.test",
      },
    },
  ],
});
