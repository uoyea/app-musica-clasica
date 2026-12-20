import { leerConfiguracion } from "./configuracion.js";

// Esqueleto: los lotes se implementan con specs/F-22.md.
const configuracion = leerConfiguracion(process.env);
console.log(`Configuración correcta. API: ${configuracion.API_URL}`);
console.log("La generación por lotes (F-22) todavía no está implementada.");
