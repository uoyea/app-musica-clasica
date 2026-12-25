/** Valores solo para los tests. No sirven en ningún otro sitio. */
export const TEST_WEB_ORIGIN = "http://localhost:3100";
export const TEST_SUPERADMIN_EMAIL = "superadmin@example.test";

export const TEST_ENV = {
  SUPERADMIN_EMAIL: TEST_SUPERADMIN_EMAIL,
  GOOGLE_CLIENT_ID: "test-client-id",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  GOOGLE_CALLBACK_URL: `${TEST_WEB_ORIGIN}/api/auth/google/callback`,
  JWT_ACCESS_SECRET: "solo-para-tests-0123456789-abcdefghij",
  COOKIE_SECRET: "solo-para-tests-9876543210-abcdefghij",
  TRUST_PROXY: "1",
  // La consola, en silencio: los tests comprueban lo que llega a app_logs.
  LOG_LEVEL: "silent",
};
