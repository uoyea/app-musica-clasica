# 0009: Reparto de las peticiones de IA y cuenta de la cuota

**Estado:** Aceptado · **Fecha:** 2026-12-28

## Contexto

La spec de [proveedores de IA](../../specs/proveedores-ia.md) pide no pasarse nunca de la cuota gratuita de Groq y Cloudflare, no enviar una petición de más de 8.000 tokens y cambiar de proveedor si uno falla. Los tokens exactos solo los da el proveedor después de responder, y no hay tokenizador sin una dependencia nueva.

## Decisión

- **Contrato:** cada `LlmProvider` hace una sola petición y devuelve el dato validado con Zod, el modelo y los tokens, o lanza uno de tres errores (sin cuota, no disponible, respuesta no válida). Un cuarto error, petición demasiado grande, señala un fallo de quien la prepara y no se envía.
- **`LlmRouter`** (`packages/ai`): elige el proveedor según el orden de la configuración, comprueba la cuota, reintenta hasta 2 veces una respuesta no válida, cambia de proveedor y guarda lo gastado. La API lo usa a través de `AiService`.
- **Estimación antes de enviar:** caracteres de las instrucciones, los datos y el esquema entre 3, más 250 tokens fijos por petición, más 2.048 tokens por imagen, más el máximo de la respuesta. Sobrestima un poco a propósito. Los 250 fijos cubren lo que añade el proveedor: en la prueba real con `pnpm ai:check` (2026-12-28), Groq contó 227 tokens donde el texto daba unos 90. La cuota se cuenta con lo que el proveedor dice que se ha gastado.
- **Cuota:** se cuenta en `ai_usage` (PostgreSQL), así que sobrevive a un reinicio y vale con varias instancias. En Groq, por modelo, el minuto y el día se cuentan hacia atrás desde ahora (60 segundos y 24 horas). En Cloudflare, las neuronas de todos los modelos desde las 00:00 UTC, con el precio por modelo de su página de precios.
- **429:** el proveedor no se vuelve a llamar hasta la hora que indica (`retry-after`); sin ella, un minuto. Se recuerda en memoria.
- **Configuración:** las claves van en `.env`. Modelos, límites, precios y orden van en `apps/api/src/ai/ai-config.ts`: cambiarlos es un cambio de código revisado.

## Consecuencias

- Sin dependencias nuevas: los proveedores se llaman con `fetch`.
- Dos peticiones a la vez pueden pasar la comprobación las dos y rozar el límite. Si el proveedor responde 429, se respeta su espera y se pasa al otro.
- Con varias instancias, el bloqueo tras un 429 no se comparte: cada instancia lo aprende con su propio 429.
- La cola (`ai_jobs`), las prioridades entre quien espera, la cola y las tareas programadas, y el límite por persona se hacen con F-03, cuando haya fichas que generar. El [ADR 0010](0010-fichas-en-local.md) cambia esto: las fichas ya no pasan por la IA externa, y la cola y el límite por persona se hacen con la primera funcionalidad que los use.
