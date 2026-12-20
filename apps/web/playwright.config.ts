import { defineConfig, devices } from "@playwright/test";

// Puerto propio, para no chocar con "pnpm dev".
const BASE_URL = "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: BASE_URL, trace: "on-first-retry" },
  projects: [
    { name: "android", use: devices["Pixel 7"] },
    { name: "iphone", use: devices["iPhone 15"] },
    { name: "desktop", use: devices["Desktop Chrome"] },
  ],
  webServer: {
    // Se prueba la versión de producción: el service worker no se registra en desarrollo.
    command: "pnpm exec next build && pnpm exec next start --port 3100",
    url: `${BASE_URL}/es`,
    timeout: 180_000,
  },
});
