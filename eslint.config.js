import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

// apps/web tiene su propia configuración, con las reglas de Next.js.
export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "apps/web/**", "apps/api/src/generated/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: globals.node } },
);
