# 0014. Programa del generador en el PC

- **Estado:** Aceptado
- **Fecha:** 2026-12-30

## Contexto

`pnpm generator:start` ([F-22](../../specs/F-22.md), parte 2b de [F-03](../../specs/F-03.md)) reserva obras, genera sus fichas con Ollama y las entrega a la API, que las comprueba ([ADR 0013](0013-generador-local-y-entregas.md)). En las pruebas con los modelos reales, `gemma4:12b` devolvía a menudo respuestas vacías o cortadas.

## Decisión

- **API propia de Ollama (`/api/chat`), no la compatible con OpenAI** (acordado con el autor el 2026-12-30). Ollama carga los modelos con una ventana de 4.096 tokens, y la entrada puede llegar a unos 6.000 (12 fragmentos de hasta 512). La API compatible no deja cambiar la ventana en cada petición. La propia sí: se piden 16.384 tokens (`num_ctx`). Solo en `localhost`.
- **Sin razonamiento** (`think: false`). `gemma4:12b` razona antes de responder, se gastaba la ventana y la respuesta llegaba vacía. Sin razonar, en las pruebas no ha fallado ninguna petición y la ficha tarda 1 minuto en vez de 2 o 3.
- **Referencias cortas.** El modelo ve los fragmentos como F1, F2… y no sus UUID. Una afirmación que cita una referencia que no existe se quita. Si el texto lleva las referencias escritas, como «(F1)», se borran: el lector no sabe qué son.
- **Por tandas.** Cada modelo hace todas las fichas reservadas antes de pasar al siguiente: redactar, repasar, redactar otra vez lo que perdió más de la mitad (una vez), repasar lo nuevo, traducir y entregar. Así Ollama no cambia de modelo en cada ficha.
- **Repaso por sección**, una llamada cada una. Una afirmación sin veredicto cuenta como sin respaldo.
- **Evaluación sin tocar la cola** (acordado con el autor el 2026-12-30). `pnpm generator:evaluate` pide el contexto con `GET /api/generator/works/{wikidataId}/context`, con el mismo token, que no reserva. Las obras van por su id de Wikidata, porque el código corto se crea al azar en cada base de datos. Por ahora evalúa fichas normales: el análisis completo se añade cuando se programe.
- **Reintentos.** Hasta 3 veces si la respuesta no cumple el esquema. Si Ollama no responde, el programa libera sus reservas y se para. Si la API no responde, espera 30 s y sigue. Una entrega se intenta 3 veces y, si no, la obra vuelve a la cola cuando caduca su reserva.

## Consecuencias

- Con 16.384 tokens, `ministral-3:14b` no cabe entero en una tarjeta de 12 GB (va un 15 % en la CPU) y es algo más lento. Con 8.192 cabría, pero no entran la entrada y la respuesta más grandes. Se tiene en cuenta al elegir los modelos (`pnpm generator:evaluate`).
- Las instrucciones tienen versión (`PROMPT_VERSION`), que va en cada entrega. Cambiarlas obliga a subirla.
