# 0013. Token, reservas y comprobación de las entregas del generador

- **Estado:** Aceptado
- **Fecha:** 2026-12-30

## Contexto

[F-22](../../specs/F-22.md) conecta el programa del PC con la API, y [F-03](../../specs/F-03.md) fija qué se comprueba antes de publicar una ficha. El servidor no se fía de lo que recibe: el programa del PC puede tener un fallo, y su token podría filtrarse.

## Decisión

- **Token propio, no una sesión.** 32 bytes aleatorios con el prefijo `gen_`, guardados solo como hash SHA-256. Un índice único parcial asegura que solo hay uno sin revocar. Caduca a los 90 días y deja de valer si quien lo creó ya no es el SuperAdmin. Los endpoints del generador son `@Public()` para la sesión, pero los protege `GeneratorTokenGuard`. El guard de sesión rechaza el token, porque no es un token de acceso firmado.
- **Reservas con `FOR UPDATE SKIP LOCKED`.** Dos generadores a la vez no se llevan la misma obra. Cada reserva recibe un id nuevo (`uuidv7()`), así que la de una obra que caducó y se volvió a reservar ya no vale (`RESERVATION_EXPIRED`).
- **Entrega idempotente por id de reserva.** Una entrega repetida no se vuelve a comprobar ni duplica nada. Responde el estado que ya tenía, con `alreadyDelivered: true` y los recuentos a 0.
- **Cifras con dígitos** (acordado con el autor el 2026-12-30). Cada número de una afirmación tiene que estar en sus fragmentos citados o en los datos verificados: títulos, años del compositor, datos básicos y movimientos. Un fragmento `BOOK` no respalda cifras. Las cifras escritas con letras las vigila el repaso del PC.
- **Tres secciones de texto** ([análisis completo](../../specs/analisis-completo.md)): «La obra» (`ABOUT`), «Cómo es» (`FORM_OVERVIEW`) y «Forma y análisis» (`FORM_ANALYSIS`). El contexto dice el nivel de la ficha. Las peticiones son siempre de ficha normal, y una ficha normal que trae «Forma y análisis» se rechaza entera (`VALIDATION_ERROR`): es un fallo del generador. Una sección se queda fuera si pierde su parte principal: los párrafos de «Cómo es», todos los movimientos o, en «La obra», los párrafos de todos sus apartados. Un apartado de «La obra» que pierde sus párrafos se quita solo ([fichas extensas](../../specs/fichas-extensas.md)).
- **Traducción, todo o nada.** El catalán se guarda solo si tiene las mismas secciones, citas y cifras que el castellano. Si no, se descarta entera y el castellano se publica igual.
- **1 MB solo para el generador.** Un primer lector de JSON acepta hasta 1 MB, pero solo en `/api/generator/`. El resto de la API sigue con el límite de 100 KB.

## Consecuencias

- Las cifras que la fuente escribe con letras («cuatro movimientos») no respaldan una afirmación con «4». El programa del PC tiene que pedir al modelo que copie las cifras tal como vienen, y el repaso lo comprueba.
- Los datos básicos se buscan en Wikidata una sola vez (`works.facts_fetched_at`). Si cambian, hará falta una forma de volver a buscarlos (F-17).
