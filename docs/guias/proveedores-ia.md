# Claves de los proveedores de IA

La app usa Groq y Cloudflare Workers AI en su plan gratuito ([spec](../../specs/proveedores-ia.md)). Las claves van en `.env` y nunca se suben a git. Basta con una de las dos: sin ninguna, la app funciona con la IA desactivada.

## Groq

1. Crea una cuenta en [console.groq.com](https://console.groq.com).
2. Crea una clave en la sección de claves de la API ([documentación](https://console.groq.com/docs/quickstart)).
3. Ponla en `.env` como `GROQ_API_KEY`.

Antes de publicar la app, activa en la cuenta la opción de no guardar ningún dato (Zero Data Retention), como dice la spec.

## Cloudflare Workers AI

1. Crea una cuenta en [dash.cloudflare.com](https://dash.cloudflare.com). El plan gratuito basta: al acabarse las 10.000 neuronas del día da error y no cobra.
2. Copia el id de la cuenta (32 caracteres) en `.env` como `CLOUDFLARE_ACCOUNT_ID` ([dónde está](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/)).
3. Crea un token de la API con permiso **solo** para Workers AI ([documentación](https://developers.cloudflare.com/workers-ai/get-started/rest-api/)) y ponlo como `CLOUDFLARE_API_TOKEN`.

## Comprobar que responden

```sh
pnpm ai:check
```

Manda una pregunta pequeña a cada proveedor con clave, con los modelos de redactar y de trabajos sencillos, y dice si responde con el JSON pedido, cuánto tarda y cuántos tokens gasta. Gasta un poco de cuota real.

Hay que lanzarlo al menos una vez con Cloudflare antes de darlo por bueno: su documentación no garantiza que `gpt-oss` cumpla el esquema JSON.
