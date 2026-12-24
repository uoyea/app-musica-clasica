# Proveedores de IA

**Estado:** Aprobada · **Fecha:** 2026-12-24

## Objetivo

Que cualquier funcionalidad pueda pedir algo a una IA sin saber cuál es, con respuestas siempre validadas y sin pasarse nunca de la cuota gratuita.

Es un trabajo interno, sin pantallas ni endpoints. Lo usan F-02, F-03, F-10 a F-12, F-14 a F-16 y F-22. No tiene número propio.

## Flujo

1. Una funcionalidad pide un trabajo y dice de qué tipo es: redactar, sencillo o leer una imagen.
2. La app mira si queda cuota y elige el modelo de ese tipo.
3. La IA responde en JSON y la app lo valida con su esquema Zod.
4. Si no queda cuota, el trabajo pasa a la cola y se hace cuando la haya.

## Reglas de negocio

### Proveedores

| Proveedor             | Dónde                                  | Para qué                           |
| --------------------- | -------------------------------------- | ---------------------------------- |
| Cloudflare Workers AI | La API                                 | Lo que se pide desde la app        |
| Groq                  | La API                                 | Lo que se pide desde la app        |
| Ollama                | El PC del SuperAdmin (generador local) | Los lotes de fichas (F-22)         |
| Falso                 | Los tests                              | Respuestas fijas, sin gastar cuota |

- Los dos proveedores externos se usan en su **plan gratuito**, con el mismo modelo para redactar. Si uno agota su cuota o falla, se pasa al otro; si fallan los dos, a la cola (RN-17).
- Cuando alguien está esperando, se prueba primero Cloudflare, que no limita los tokens por minuto. Los trabajos de la cola prueban primero Groq. El orden va en la configuración.
- Añadir otro proveedor consiste en implementar `LlmProvider` y ponerlo en la configuración.
- Gemini se descarta porque [sus condiciones](https://ai.google.dev/gemini-api/terms) solo permiten sus servicios de pago en apps para usuarios del Espacio Económico Europeo.
- El proveedor falso no se puede configurar en producción: la app no arranca.
- Un proveedor sin clave no se usa. Sin ninguna clave, la app arranca con la IA desactivada y el resto funciona. Los trabajos fallan con «no disponible».

### Modelos

| Tipo de trabajo                                           | Groq                  | Cloudflare                      |
| --------------------------------------------------------- | --------------------- | ------------------------------- |
| `WRITE`: redactar fichas, recomendaciones y textos        | `openai/gpt-oss-120b` | `@cf/openai/gpt-oss-120b`       |
| `LIGHT`: comprobar afirmaciones, traducir y extraer datos | `openai/gpt-oss-20b`  | `@cf/openai/gpt-oss-20b`        |
| `VISION`: leer carátulas de discos                        | `qwen/qwen3.8-27b`    | `@cf/google/gemma-4-26b-a4b-it` |

- Están en la configuración, porque los proveedores retiran modelos con pocas semanas de aviso.
- Si un modelo ya no existe, se guarda un error en los logs técnicos (F-18) y se pasa al otro proveedor.
- De cada respuesta se devuelve también el modelo y los tokens gastados, para guardarlos con el contenido generado.

### Respuestas

- Se pide siempre JSON con el esquema de la respuesta. Groq garantiza que lo cumple con su modo estricto; Cloudflare no lo garantiza, así que ahí la validación es la que decide.
- Toda respuesta se valida con Zod. Si no cumple, se reintenta hasta 2 veces; después, falla.
- Cada petición espera 60 segundos como máximo.

### Cuota

- Límites gratuitos de hoy, que van en la configuración:
  - **Groq**, por modelo: 10 peticiones por minuto, 100 al día, 8.000 tokens por minuto y 200.000 al día.
  - **Cloudflare**, entre todos los modelos: 10.000 «neuronas» al día, su unidad de gasto. Se renuevan a las 00:00 UTC. Al acabarse, da error y no cobra, mientras la cuenta siga en el plan gratuito.
- Una petición, con su respuesta, no puede pasar de 8.000 tokens, para que valga en los dos. Las fichas se redactan por secciones, una petición por sección.
- La app cuenta lo que gasta y no envía una petición que se pasaría del límite. Si es el del minuto, espera; si es el del día, pasa al otro proveedor.
- Si aun así un proveedor responde que se ha superado la cuota, se respeta el tiempo de espera que indica.
- Lo que un usuario está esperando va antes que la cola, y la cola antes que las tareas programadas (RN-18).

Con estos límites salen unas 15 fichas nuevas al día: 8 con Cloudflare y 7 con Groq. Con Groq, cada una tarda unos 4 minutos por su límite por minuto; con Cloudflare debería tardar menos, pero hay que medirlo. Son estimaciones, con unos 28.000 tokens por ficha. La especificación general preveía de 20 a 40 segundos: F-03 tendrá que mostrar las secciones según se terminan.

### Límite por persona

- Cada usuario puede generar **2 fichas nuevas al día**, contadas por el día natural de Madrid. El número va en la configuración. El SuperAdmin no tiene límite.
- Ver fichas que ya existen no cuenta, y traducirlas tampoco.
- Al llegar al límite, puede dejar pedidas hasta 5 obras. Se generan los días siguientes, dentro de su límite.
- Si la obra ya la ha pedido otra persona, se une a esa petición y no le cuenta.
- Una ficha que falla no cuenta.
- Un visitante sin sesión nunca provoca una llamada a la IA, tampoco para traducir. Es más estricto que RN-22, por decisión del autor.

### Cola

- Está en PostgreSQL y sobrevive a un reinicio. La API hace los trabajos de uno en uno, por orden de llegada.
- Una obra solo puede estar una vez en la cola.
- Un trabajo que falla se reintenta a los 5 minutos, a la hora y a las 6 horas. Después queda como fallido y se guarda en los logs técnicos.
- Quedarse sin cuota no cuenta como fallo.
- La cola guarda solo referencias (qué obra y quién la pide), nunca textos.
- Si alguien borra su cuenta, sus trabajos siguen sin su referencia.

### Privacidad y seguridad

- Las claves van en `.env` (`GROQ_API_KEY`, `CLOUDFLARE_ACCOUNT_ID` y `CLOUDFLARE_API_TOKEN`) y nunca llegan al navegador. El token de Cloudflare solo tiene permiso para usar Workers AI.
- A los proveedores no se les envía nunca el nombre, el correo ni el id del usuario.
- Las notas del diario (F-10) sí se procesan con ellos. La política de privacidad tiene que nombrar a los dos y decir que los datos pueden procesarse fuera de la Unión Europea.
- Groq [no guarda](https://console.groq.com/docs/your-data) las peticiones por defecto, salvo registros de hasta 30 días por fallos o abusos. Antes de publicar la app se activa en la cuenta la opción de no guardar nada (Zero Data Retention).
- Cloudflare [no guarda](https://developers.cloudflare.com/workers-ai/platform/data-usage/) las peticiones ni las usa para entrenar modelos.
- Las instrucciones y los datos van separados. Lo que escribe un usuario o viene de una fuente es siempre un dato.
- Ni los textos enviados ni las respuestas se guardan en los logs.
- Ollama solo se usa en el propio PC (`localhost`).

## Contrato

`LlmProvider`, en `packages/ai`, cambia respecto al del esqueleto:

- La petición lleva también el tipo de trabajo, el máximo de tokens de la respuesta y, si las hay, las imágenes.
- La respuesta pasa a ser el dato validado, el modelo y los tokens gastados.
- Los errores son tres: sin cuota (con la hora a la que se puede reintentar), no disponible y respuesta no válida.

## Datos

| Tabla      | Campos                                                                                                                                                                              |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ai_usage` | id, provider, model, kind, input_tokens, output_tokens, success, created_at                                                                                                         |
| `ai_jobs`  | id, type, target_id, requested_by_id (vacío si se borra la cuenta), status (`PENDING`, `RUNNING`, `DONE`, `FAILED`), attempts, next_attempt_at, error_code, created_at, finished_at |

`ai_usage` no guarda quién hizo la petición. Se borra a los 90 días, igual que los trabajos terminados.

## Criterios de aceptación

### Respuestas

- **Dada** una respuesta que cumple el esquema, **cuando** llega, **entonces** se devuelve con su modelo y sus tokens.
- **Dada** una respuesta no válida y después una válida, **cuando** se pide un trabajo, **entonces** se devuelve la segunda.
- **Dadas** tres respuestas no válidas, **cuando** se pide un trabajo, **entonces** falla como «respuesta no válida» y no se hace una cuarta petición.
- **Dado** un trabajo con una imagen, **cuando** se pide, **entonces** va al modelo de `VISION`.

### Cuota y proveedores

- **Dada** la cuota diaria de Cloudflare agotada, **cuando** se pide una ficha, **entonces** se genera con Groq.
- **Dada** la cuota diaria de los dos agotada, **cuando** se pide una ficha, **entonces** no se llama a ninguno y la obra queda en la cola.
- **Dado** un trabajo de la cola con cuota en los dos, **cuando** le toca, **entonces** va a Groq.
- **Dado** el límite por minuto alcanzado, **cuando** llega otra petición, **entonces** espera y se hace después.
- **Dada** una petición de más de 8.000 tokens, **cuando** se intenta enviar, **entonces** falla sin llamar a nadie.
- **Dado** un proveedor caído, **cuando** se pide un trabajo, **entonces** lo hace el otro.
- **Dada** solo la clave de Groq, **cuando** se pide un trabajo, **entonces** lo hace Groq.
- **Dado** que Groq responde 429 con un tiempo de espera, **cuando** ocurre, **entonces** no se le vuelve a llamar antes.
- **Dado** un entorno sin ninguna clave, **cuando** arranca la app, **entonces** funciona y los trabajos de IA fallan como «no disponible».
- **Dado** el proveedor falso en producción, **cuando** arranca la app, **entonces** se detiene con un error claro.

### Límite por persona

- **Dado** un Oyente que ya ha generado 2 fichas hoy, **cuando** pide otra, **entonces** no se genera y puede dejarla pedida.
- **Dado** ese Oyente al día siguiente, **cuando** la cola avanza, **entonces** se genera la que dejó pedida.
- **Dado** el SuperAdmin con 2 fichas generadas hoy, **cuando** pide otra, **entonces** se genera.
- **Dado** un Oyente en su límite, **cuando** abre una ficha que ya existe, **entonces** la ve.
- **Dadas** dos personas que piden la misma obra a la vez, **cuando** termina, **entonces** se ha generado una sola vez.
- **Dado** un Oyente con 5 obras pedidas, **cuando** pide una sexta, **entonces** se rechaza.

### Cola

- **Dado** un trabajo en marcha, **cuando** la API se reinicia, **entonces** se retoma.
- **Dado** un trabajo que falla cuatro veces, **cuando** ocurre, **entonces** queda como fallido y aparece en los logs técnicos.
- **Dado** un usuario con obras pedidas, **cuando** borra su cuenta, **entonces** los trabajos siguen y ya no llevan su referencia.

### Privacidad

- **Dado** cualquier trabajo, **cuando** se envía a un proveedor, **entonces** la petición no contiene el nombre, el correo ni el id del usuario.
- **Dado** un fallo de un proveedor, **cuando** se guarda en los logs, **entonces** no aparecen la clave, el texto enviado ni la respuesta.

Los tests usan el proveedor falso y respuestas de ejemplo. Nunca llaman a una IA real.

## Fuera de esta spec

- Las instrucciones y el esquema de cada sección de la ficha: F-03.
- Los mensajes y pantallas de espera, cola y límite: F-03.
- Qué modelo usa Ollama y cómo se conecta el generador: F-22.
- Ver el gasto de cuota en el panel: se puede añadir a F-18 más adelante.

## Dependencias nuevas

Ninguna. Los tres proveedores se usan con `fetch`, que ya trae Node.

Antes de dar por bueno a Cloudflare hay que probar que `gpt-oss-120b` responde allí con el JSON pedido y en un tiempo razonable.

## Dudas abiertas

Ninguna.
