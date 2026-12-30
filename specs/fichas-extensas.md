# Fichas más extensas

**Estado:** Aprobada · **Fecha:** 2026-12-30

## Objetivo

Que la ficha normal cuente más y con palabras propias. Las primeras fichas reales (2026-12-30) salieron cortas: «La obra» se redactaba con 12 fragmentos como máximo y «Cómo es» era un solo párrafo. Además, nada impedía que una afirmación copiara su fuente.

No tiene número propio: cambia la ficha ([F-03](F-03.md)), la búsqueda de fragmentos del [RAG](rag.md) y el generador ([F-22](F-22.md)).

Las fuentes que no son Wikipedia (el manual _Understanding Music_ y los libros de dominio público) ya están aprobadas en la parte 2 del [RAG](rag.md). Se programan justo después de esta spec y antes del primer lote grande (acordado con el autor el 2026-12-30).

## Reglas de negocio

### «La obra», en tres apartados

Acordado con el autor el 2026-12-30.

| Apartado                 | Qué cuenta                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| **Origen y composición** | Por qué y cuándo se escribió, el encargo si lo hubo, qué momento vivía el compositor y cómo la compuso |
| **Estreno y recepción**  | El estreno, las primeras interpretaciones, cómo se recibió, las revisiones y la publicación            |
| **Legado**               | El lugar que ocupa hoy, su influencia y su presencia en el repertorio                                  |

- Van en ese orden y con su título.
- Cada apartado tiene de 1 a 3 párrafos, y puede llevar 1 más en «Profundizar».
- Un apartado sin ninguna afirmación respaldada no aparece. «La obra» aparece si le queda al menos uno.
- Cada apartado busca sus propios fragmentos, se redacta en su propia llamada y se repasa en otra. Si el repaso le quita más de la mitad, se redacta otra vez, una sola vez.

### «Cómo es»

Acordado con el autor el 2026-12-30.

- De 1 a 3 párrafos: la forma y sus partes, para qué instrumentos o voces es y su carácter. Hasta 2 más en «Profundizar».
- Sin apartados. Si las fuentes solo dan para un párrafo, se queda en uno.
- Con análisis completo, «Forma y análisis» no cambia y no repite lo que cuenta «Cómo es».

### Búsqueda de fragmentos

- Una ficha normal hace 4 búsquedas: una por apartado de «La obra» y una para «Cómo es». Cada una devuelve como mucho 12 fragmentos, con las reglas de siempre: si la obra tiene textos propios, como mucho 3 del compositor, y hasta 4 puestos para fuentes que no son Wikipedia.
- Un mismo fragmento puede salir en varias búsquedas. Para el modelo tiene una sola referencia (F1, F2…) en toda la ficha.
- Cada llamada lleva solo los fragmentos de su búsqueda. Así cabe en la ventana del modelo local (16.384 tokens, [ADR 0014](../docs/adr/0014-programa-del-generador.md)).
- Los textos cortos de la IA externa no cambian: 8 fragmentos por tema.

### Control de copia

Acordado con el autor el 2026-12-30.

- Una afirmación que repite **8 palabras seguidas o más** de un fragmento que cita se quita, como una sin respaldo.
- Se compara sin mayúsculas, acentos ni signos de puntuación.
- No cuenta como copia una secuencia que está dentro del título de la obra (en cualquier idioma) o del título de uno de sus movimientos.
- Lo comprueba el PC antes del repaso y otra vez el servidor al recibir la ficha. Lo que quita cuenta para la regla de redactar otra vez.
- El resumen de `pnpm generator:evaluate` dice cuántas afirmaciones se quitaron por copia.

### Cuánto tarda

- Una ficha normal pasa de 2 llamadas para redactar y 2 para repasar a 4 y 4, más la de los datos básicos y la traducción. Tardará más o menos el doble. Se mide con `pnpm generator:evaluate`.

### Fichas ya generadas

- Las fichas generadas antes de este cambio solo existen en el PC del autor. Al migrar se borran sus secciones «La obra» y «Cómo es», con sus traducciones y sus citas, y sus obras vuelven a la cola para generarse con el formato nuevo (acordado con el autor el 2026-12-30). Los datos básicos se conservan.

## Criterios de aceptación

- **Dada** una obra con fuentes para los tres apartados, **cuando** se genera, **entonces** «La obra» tiene «Origen y composición», «Estreno y recepción» y «Legado», en ese orden y con 1 a 3 párrafos cada uno.
- **Dado** un apartado al que el repaso le quita todas las afirmaciones, **cuando** se entrega, **entonces** no aparece y los otros sí.
- **Dado** un apartado que pierde más de la mitad en el repaso, **cuando** termina el repaso, **entonces** se redacta otra vez solo ese apartado, una vez.
- **Dada** una ficha normal, **cuando** se genera, **entonces** cada llamada lleva como mucho 12 fragmentos, y un fragmento que sale en dos búsquedas tiene la misma referencia.
- **Dadas** fuentes que solo dan para un párrafo de «Cómo es», **cuando** se genera, **entonces** tiene uno.
- **Dada** una afirmación que repite 8 palabras seguidas de su fragmento, **cuando** se comprueba en el PC o en el servidor, **entonces** se quita.
- **Dada** una afirmación que solo repite el título de la obra o de un movimiento, **cuando** se comprueba, **entonces** no cuenta como copia.
- **Dada** una afirmación con 7 palabras seguidas de su fragmento, **cuando** se comprueba, **entonces** no se quita por copia.
- **Dada** una ficha generada con el formato anterior, **cuando** se migra, **entonces** se borran «La obra» y «Cómo es», y la obra vuelve a la cola.

Los tests usan el proveedor falso y nunca un modelo real.

## Fuera de esta spec

- Fuentes nuevas, además de las aprobadas en el [RAG](rag.md). Cada una exige revisar antes su licencia.
- Las obras que no están enlazadas con Wikidata ni encuentran su artículo, como la Sinfonía n.º 1 de Mahler: se decide con la evaluación de los modelos.
- La página de la ficha (F-03, parte 2c), que se hace después con este formato.
