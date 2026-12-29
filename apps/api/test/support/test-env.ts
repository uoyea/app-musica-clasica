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
  // Los tests nunca llaman a Wikipedia: este contacto solo sirve para validar la configuración.
  EXTERNAL_API_CONTACT: "https://github.com/uoyea/app-musica-clasica",
  // Los tests nunca llaman a una IA real: se anulan las claves que haya en el .env de la raíz.
  GROQ_API_KEY: "",
  CLOUDFLARE_ACCOUNT_ID: "",
  CLOUDFLARE_API_TOKEN: "",
  AI_FAKE: "false",
};
