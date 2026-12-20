import { loadConfig } from "./config.js";

// Esqueleto: los lotes se implementan con specs/F-22.md.
const config = loadConfig(process.env);
console.log(`Configuración correcta. API: ${config.API_URL}`);
console.log("La generación por lotes (F-22) todavía no está implementada.");
