import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// El .env es común y está en la raíz. La web solo toma lo suyo: los secretos de la API no.
const envPath = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envPath)) {
  const env = parseEnv(readFileSync(envPath, "utf8"));
  for (const name of ["API_URL", "LEGAL_OWNER_NAME", "LEGAL_CONTACT_EMAIL", "SITE_URL"]) {
    if (env[name]) process.env[name] ??= env[name];
  }
}

const config: NextConfig = {
  poweredByHeader: false,
  turbopack: { root: fileURLToPath(new URL("../..", import.meta.url)) },
  async rewrites() {
    // La web y la API comparten dominio: el navegador solo habla con la web.
    const apiUrl = process.env.API_URL ?? "http://localhost:3001";
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Nadie puede meter la web en un marco para que se pulse algo sin querer.
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // El navegador debe ver siempre la última versión del service worker.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(config);
