# Proveedores de IA

**Estado:** Aprobada · **Fecha:** 2026-12-24 · **Revisada:** 2026-12-29 (solo textos cortos y tope único por persona)

## Objetivo

Que cualquier funcionalidad pueda pedir algo a una IA sin saber cuál es, con respuestas siempre validadas y sin pasarse nunca de la cuota gratuita.

La IA externa hace **lo corto y a petición**. Las fichas completas de obras y compositores, con su mapa y su traducción, las genera el PC del SuperAdmin ([F-22](F-22.md), [ADR 0010](../docs/adr/0010-fichas-en-local.md)).

Es un trabajo interno, sin pantallas ni endpoints. Lo usan F-02, F-03, F-10 a F-12, F-14 a F-16 y F-22. No tiene número propio.

## Flujo

1. Una funcionalidad pide un trabajo y dice de qué tipo es: redactar, sencillo o leer una imagen.
2. La app mira si queda cuota y elige el modelo de ese tipo.
3. La IA responde en JSON y la app lo valida con su esquema Zod.
4. Si no queda cuota y alguien está esperando, la app se lo dice y le propone volver más tarde. Los trabajos de la cola esperan a que la haya.

## Reglas de negocio

### Proveedores

| Proveedor             | Dónde                                  | Para qué                                |
| --------------------- | -------------------------------------- | --------------------------------------- |
| Cloudflare Workers AI | La API                                 | Lo que se pide desde la app             |
| Groq                  | La API                                 | Lo que se pide desde la app             |
| Ollama                | El PC del SuperAdmin (generador local) | Las fichas completas y los lotes (F-22) |
| Falso                 | Los tests                              | Respuestas fijas, sin gastar cuota      |

- Los dos proveedores externos se usan en su **plan gratuito**, con el mismo modelo para redactar. Si uno agota su cuota o falla, se pasa al otro; si fallan los dos, lo que alguien espera responde «no disponible» y lo de la cola se reintenta.
- Cuando alguien está esperando, se prueba primero Cloudflare, que no limita los tokens por minuto. Los trabajos de la cola prueban primero Groq. El orden va en la configuración.
- Añadir otro proveedor consiste en implementar `LlmProvider` y ponerlo en la configuración.
- Gemini se descarta porque [sus condiciones](https://ai.google.dev/gemini-api/terms) solo permiten sus servicios de pago en apps para usuarios del Espacio Económico Europeo.
- El proveedor falso no se puede configurar en producción: la app no arranca.
- Un proveedor sin clave no se usa. Sin ninguna clave, la app arranca con la IA desactivada y el resto funciona. Los trabajos fallan con «no disponible».

### Modelos

| Tipo de trabajo                                                  | Groq                  | Cloudflare                      |
| ---------------------------------------------------------------- | --------------------- | ------------------------------- |
| `WRITE`: redactar recomendaciones, explicaciones y textos cortos | `openai/gpt-oss-120b` | `@cf/openai/gpt-oss-120b`       |
| `LIGHT`: comprobar afirmaciones, traducir y extraer datos        | `openai/gpt-oss-20b`  | `@cf/openai/gpt-oss-20b`        |
| `VISION`: leer carátulas de discos                               | `qwen/qwen3.8-27b`    | `@cf/google/gemma-4-26b-a4b-it` |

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
- Una petición, con su respuesta, no puede pasar de 8.000 tokens, para que valga en los dos. No afecta a las fichas, que se redactan en el PC.
- La app cuenta lo que gasta y no envía una petición que se pasaría del límite. Si es el del minuto, espera; si es el del día, pasa al otro proveedor.
- Si aun así un proveedor responde que se ha superado la cuota, se respeta el tiempo de espera que indica.
- Lo que un usuario está esperando va antes que la cola, y la cola antes que las tareas programadas (RN-18).

Con estos límites caben al día unas 120 tandas de recomendaciones (de 3.000 a 3.500 tokens cada una) o unas 70 explicaciones del mapa (unos 6.000), si solo hubiera de un tipo. Con 3 o 4 usos por persona, da para unas 30 personas activas al día. Son estimaciones sin medir. Lo que se guarda para todos, como las explicaciones, se paga una sola vez.

### Límite por persona

- Cada persona tiene **10 usos de IA al día**, en total y no por funcionalidad, contados por el día natural de Madrid. El número va en la configuración. El SuperAdmin no tiene límite.
- Hace falta cuenta para usar la IA.

| Cuenta como un uso                                                                      | Spec       |
| --------------------------------------------------------------------------------------- | ---------- |
| Una tanda de recomendaciones; con una frase, la frase y su primera tanda cuentan juntas | F-11, F-12 |
| Explicar una relación del mapa o ampliarlo                                              | F-04       |
| El texto de un intérprete                                                               | F-07       |
| Leer una carátula, o buscar fuera con ayuda de la IA                                    | F-02       |
| «Para ampliar», si la ficha llegó sin él                                                | F-03, F-23 |
| Crear el perfil de oyente                                                               | F-15       |

- **No cuentan:** ver lo que ya existe, pedir una ficha, traducir un contenido que ya existe, lo que se hace de madrugada (notas del diario y renovación del perfil) ni el trabajo de los Admins, que tiene su propio límite (F-17).
- Un uso que falla no cuenta. Si dos personas piden a la vez lo mismo, se hace una vez y cuenta solo a la primera.
- Agotado el tope, lo que se puede hacer sin IA sigue funcionando: las recomendaciones y la búsqueda fuera. Lo demás responde `DAILY_LIMIT_REACHED` y la app lo explica.
- Los límites que no son de IA siguen en su spec, como las 30 búsquedas fuera y las 10 obras añadidas al día de F-02.
- Un visitante sin sesión nunca provoca una llamada a la IA, tampoco para traducir. Es más estricto que RN-22, por decisión del autor.

### Cola

- Es la de los trabajos de la IA externa que no espera nadie: las notas del diario (F-10), el perfil mensual (F-15) y las traducciones que hay que rehacer (F-17). La de las fichas es otra, la de F-22.
- Está en PostgreSQL y sobrevive a un reinicio. La API hace los trabajos de uno en uno, por orden de llegada.
- Un mismo trabajo solo puede estar una vez en la cola.
- Un trabajo que falla se reintenta a los 5 minutos, a la hora y a las 6 horas. Después queda como fallido y se guarda en los logs técnicos.
- Quedarse sin cuota no cuenta como fallo.
- La cola guarda solo referencias (sobre qué es el trabajo y de quién), nunca textos.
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

| Tabla           | Campos                                                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ai_usage`      | id, provider, model, kind, input_tokens, output_tokens, success, created_at                                                                                                         |
| `ai_user_usage` | user_id, date, count                                                                                                                                                                |
| `ai_jobs`       | id, type, target_id, requested_by_id (vacío si se borra la cuenta), status (`PENDING`, `RUNNING`, `DONE`, `FAILED`), attempts, next_attempt_at, error_code, created_at, finished_at |

`ai_usage` no guarda quién hizo la petición. `ai_user_usage` guarda cuántos usos lleva cada persona, nunca en qué los gastó: sirve para el tope y para «Uso y bloqueos» (F-17), entra en la descarga de datos y se borra con la cuenta. Las dos se borran a los 90 días, igual que los trabajos terminados.

## Criterios de aceptación

### Respuestas

- **Dada** una respuesta que cumple el esquema, **cuando** llega, **entonces** se devuelve con su modelo y sus tokens.
- **Dada** una respuesta no válida y después una válida, **cuando** se pide un trabajo, **entonces** se devuelve la segunda.
- **Dadas** tres respuestas no válidas, **cuando** se pide un trabajo, **entonces** falla como «respuesta no válida» y no se hace una cuarta petición.
- **Dado** un trabajo con una imagen, **cuando** se pide, **entonces** va al modelo de `VISION`.

### Cuota y proveedores

- **Dada** la cuota diaria de Cloudflare agotada, **cuando** se pide una explicación del mapa, **entonces** se genera con Groq.
- **Dada** la cuota diaria de los dos agotada, **cuando** alguien pide una explicación, **entonces** no se llama a ninguno y recibe `AI_UNAVAILABLE`; un trabajo de la cola espera a que haya cuota.
- **Dado** un trabajo de la cola con cuota en los dos, **cuando** le toca, **entonces** va a Groq.
- **Dado** el límite por minuto alcanzado, **cuando** llega otra petición, **entonces** espera y se hace después.
- **Dada** una petición de más de 8.000 tokens, **cuando** se intenta enviar, **entonces** falla sin llamar a nadie.
- **Dado** un proveedor caído, **cuando** se pide un trabajo, **entonces** lo hace el otro.
- **Dada** solo la clave de Groq, **cuando** se pide un trabajo, **entonces** lo hace Groq.
- **Dado** que Groq responde 429 con un tiempo de espera, **cuando** ocurre, **entonces** no se le vuelve a llamar antes.
- **Dado** un entorno sin ninguna clave, **cuando** arranca la app, **entonces** funciona y los trabajos de IA fallan como «no disponible».
- **Dado** el proveedor falso en producción, **cuando** arranca la app, **entonces** se detiene con un error claro.

### Límite por persona

- **Dado** un Oyente con 6 tandas de recomendaciones y 4 explicaciones hoy, **cuando** pide otra explicación, **entonces** recibe `DAILY_LIMIT_REACHED` y no se llama a la IA.
- **Dado** ese Oyente, **cuando** pide recomendaciones, **entonces** las recibe sin IA.
- **Dado** ese Oyente al día siguiente, **cuando** pide una explicación, **entonces** se genera.
- **Dado** el SuperAdmin con 10 usos hoy, **cuando** pide otro, **entonces** se hace.
- **Dado** un Oyente en su tope, **cuando** abre una ficha o una explicación que ya existe, **entonces** la ve.
- **Dado** un uso que falla, **cuando** termina, **entonces** no cuenta.
- **Dadas** dos personas que piden la misma explicación a la vez, **cuando** termina, **entonces** se ha generado una sola vez y cuenta solo a una.

### Cola

- **Dado** un trabajo en marcha, **cuando** la API se reinicia, **entonces** se retoma.
- **Dado** un trabajo que falla cuatro veces, **cuando** ocurre, **entonces** queda como fallido y aparece en los logs técnicos.
- **Dado** un usuario con trabajos en la cola, **cuando** borra su cuenta, **entonces** los trabajos siguen y ya no llevan su referencia.

### Privacidad

- **Dado** cualquier trabajo, **cuando** se envía a un proveedor, **entonces** la petición no contiene el nombre, el correo ni el id del usuario.
- **Dado** un fallo de un proveedor, **cuando** se guarda en los logs, **entonces** no aparecen la clave, el texto enviado ni la respuesta.

Los tests usan el proveedor falso y respuestas de ejemplo. Nunca llaman a una IA real.

## Fuera de esta spec

- Las instrucciones y el esquema de cada sección de la ficha: F-03.
- Pedir una ficha, su cola y su generación: F-03 y F-22.
- Los mensajes al agotar el tope: la spec de cada funcionalidad.
- Qué modelo usa Ollama y cómo se conecta el generador: F-22.
- Ver el gasto de cuota en el panel: se puede añadir a F-18 más adelante.

## Dependencias nuevas

Ninguna. Los tres proveedores se usan con `fetch`, que ya trae Node.

Antes de dar por bueno a Cloudflare hay que probar que `gpt-oss-120b` responde allí con el JSON pedido y en un tiempo razonable.

## Dudas abiertas

Ninguna.
