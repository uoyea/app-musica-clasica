# Facetas del catálogo

**Estado:** Aprobada · **Fecha:** 2026-12-30

## Objetivo

Encontrar obras por lo que son, no solo por su título: «obra para piano y banda del clasicismo», «cuartetos de cuerda románticos», «misas barrocas». Cada obra lleva unas pocas **facetas** fijas, sacadas de datos con fuente, que sirven para filtrar la búsqueda (F-02) y para cumplir los filtros del cuestionario (F-12) y de las sugerencias (F-11).

Es una pieza del catálogo, sin número propio. Depende de la [precarga del catálogo](precarga-catalogo.md) y amplía la búsqueda de [F-02](F-02.md).

## Flujo

1. Al cargar el catálogo (`pnpm catalog:import`), cada obra recibe sus facetas a partir de su título y de Wikidata.
2. La ficha de la obra (F-03) completa las que falten, con su cita.
3. En el buscador, las palabras que son facetas («piano», «banda», «clasicismo») se convierten en filtros. La app los enseña como etiquetas que se pueden quitar con un toque: «Piano ✕ · Banda ✕ · Clasicismo ✕».
4. En la página de resultados también se pueden elegir a mano, con un filtro por cada faceta.

## Reglas de negocio

### Las facetas

| Faceta    | Valores                                                                                               | Por obra   |
| --------- | ----------------------------------------------------------------------------------------------------- | ---------- |
| Plantilla | Una lista cerrada de instrumentos, voces y conjuntos (ver abajo)                                      | Varios     |
| Forma     | Las formas de las reglas de títulos: sinfonía, sonata, concierto, cuarteto, misa, réquiem…            | Una o nada |
| Época     | Las 10 de ahora: medieval, renacimiento, barroco, clasicismo, primer romanticismo… hasta el siglo XXI | Una        |
| Género    | Los 5 de ahora: cámara, teclado, orquesta, escena y vocal                                             | Una o nada |

- **Plantilla:** los instrumentos, voces y conjuntos que ya entienden las reglas de títulos, más la **banda** (_band_, _wind band_, _wind ensemble_). Cada valor tiene un código estable en inglés (`PIANO`, `WIND_BAND`, `STRING_QUARTET`) y su nombre en castellano y catalán.
- Hay además cuatro **grupos**, que son los del cuestionario de F-12: orquesta, piano, pocos instrumentos (de 2 a 9, sin orquesta ni coro) y voces. Se calculan, no se guardan aparte, y salen de dos sitios:
  - De la plantilla.
  - Del género de Open Opus, para las obras sin plantilla (decidido con el autor el 2026-12-30): `VOCAL` da voces, `ORCHESTRAL` da orquesta y `CHAMBER` da pocos instrumentos. `KEYBOARD` no da piano, porque también es órgano o clave. El género no da plantilla: solo grupos.
- Los nombres de las facetas en la interfaz van en `messages/es.json` y `ca.json`. Las palabras que entiende el buscador van en la API (ver «Buscar con facetas»).

### De dónde sale cada faceta

Cada valor guarda su fuente, como ya se hace con los títulos: `RULES` (del título), `WIKIDATA`, `SHEET` (de la ficha, con su cita) o `MANUAL` (lo corrige un Admin y la carga lo respeta).

- **Del título, sin IA:** la plantilla escrita con «for» («Sonata for violin and piano» da violín y piano) y la forma. Ya lo entienden las reglas de títulos.
- **De la forma, con una tabla cerrada:** las formas que implican una plantilla la dan, con fuente `RULES`. «Symphony» da orquesta; «String Quartet», cuarteto de cuerda; «Piano Sonata», piano; «Mass» y «Requiem», coro. Una forma que no implica nada claro (sonata, concierto sin instrumento) no da plantilla.
- **De Wikidata**, para las obras enlazadas: la instrumentación (propiedad P870), traducida a la lista cerrada. Lo que no esté en la lista no entra.
- **De la ficha (F-03):** la sección «Datos básicos» ya incluye los instrumentos, con su cita. Al publicarse la ficha, completa la plantilla si no la había.
- **Cuando hay varias fuentes** (decidido con el autor el 2026-12-30): se suman las de `RULES` y `WIKIDATA`; «Concerto for violin» con violín, orquesta de cuerda y continuo en Wikidata queda con los tres. La ficha (`SHEET`) solo rellena la plantilla de una obra que no tenga ninguna. Lo que corrige un Admin (`MANUAL`) sustituye a todo lo demás.
- **Nunca de la IA sin fuente.** Una obra sin datos se queda sin esa faceta. No se adivina.
- **Época:** la del compositor, que ya está (decidido con el autor el 2026-12-30). Una obra temprana de un compositor romántico sale como romántica.

### Buscar con facetas

- Sin IA y sin gastar cuota: un diccionario cerrado en castellano, catalán e inglés convierte palabras en facetas. Por ejemplo, «piano», «banda», «banda de música», «wind band» y «clasicismo», «clàssic», «classical». Admite plurales y no distingue mayúsculas ni acentos.
- Se convierten solas, sin preguntar (decidido con el autor el 2026-12-30). Si una sobra, como «sinfonía» en «Sinfonía fantástica», se quita con un toque.
- Las palabras convertidas no cuentan para la búsqueda por texto. Con el resto se busca como hasta ahora (F-02). Si no queda nada, salen todas las obras que cumplen los filtros, primero las destacadas.
- **Los filtros se cumplen siempre.** Una obra que no tiene esa faceta no sale. Si nada los cumple, se dice qué filtro lo impide y se ofrece quitarlo, como en F-12.
- Varias plantillas se cumplen todas a la vez: «piano y banda» pide las dos.
- Lo que se busca no se guarda ni aparece en los logs, como en F-02.

## API

| Endpoint          | Quién      | Cambio                                                                                                                              |
| ----------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/search` | Cualquiera | Admite los filtros `scoring` (varios), `form`, `epoch` y `genre`. Devuelve las facetas que ha reconocido en el texto, con su código |
| `GET /api/facets` | Cualquiera | La lista de valores de cada faceta, con cuántas obras tienen cada uno, para los filtros de la página de resultados                  |

Los dos son públicos por la misma razón que la búsqueda de F-02: el catálogo se consulta sin cuenta y no usan la IA. Un código de faceta que no existe da `VALIDATION_ERROR`.

## Datos

| Tabla         | Campos                                           |
| ------------- | ------------------------------------------------ |
| `work_facets` | work_id, kind (`SCORING`, `FORM`), value, source |

- No se repite la misma faceta y valor en una obra. Se borran con la obra.
- La época y el género siguen donde están.
- `catalog:import` rehace las facetas `RULES` y `WIKIDATA` de cada obra que cambia, y nunca toca las `SHEET` ni las `MANUAL`.

### Cobertura

Medida el 2026-12-30 sobre la copia del catálogo (25.685 obras) y Wikidata:

- 7.573 títulos llevan la plantilla con «for».
- Unas 2.900 tienen una forma que la implica, como sinfonía, cuarteto de cuerda o misa (cálculo aproximado).
- 2.584 de las 5.957 obras enlazadas tienen instrumentación en Wikidata, con 124 valores distintos y 1,9 de media por obra. Los más frecuentes son piano, violín, continuo, orquesta de cuerda, órgano, orquesta, teclado, violonchelo, voz y viola.
- Sumadas, unas 11.900 obras (el 46 %) tendrían plantilla al cargar el catálogo. El resto la recibe con su ficha.

## Criterios de aceptación

### Facetas

- **Dada** «Sonata for violin and piano in A major», **cuando** se carga, **entonces** tiene la forma sonata y la plantilla violín y piano, con fuente `RULES`.
- **Dada** «Symphony no. 5 in C minor», **cuando** se carga, **entonces** tiene la plantilla orquesta por su forma.
- **Dada** una obra enlazada con instrumentación en Wikidata, **cuando** se carga, **entonces** tiene esa plantilla con fuente `WIKIDATA`, y lo que no está en la lista cerrada no entra.
- **Dada** «Concerto for violin» con violín, orquesta de cuerda y continuo en Wikidata, **cuando** se carga, **entonces** tiene los tres, cada uno con su fuente.
- **Dada** una obra con plantilla del título, **cuando** se publica su ficha con otros instrumentos, **entonces** la plantilla no cambia.
- **Dada** una obra sin plantilla en el título, en la forma ni en Wikidata, **cuando** se carga, **entonces** no tiene plantilla.
- **Dada** una plantilla corregida por un Admin, **cuando** se vuelve a cargar el catálogo, **entonces** se respeta.

- **Dada** una obra sin plantilla y con género `VOCAL`, **cuando** se filtra por el grupo voces, **entonces** sale; **cuando** se filtra por soprano, **entonces** no sale.
- **Dada** una obra sin plantilla y con género `KEYBOARD`, **cuando** se filtra por el grupo piano, **entonces** no sale.

### Búsqueda

- **Dado** «obra para piano y banda del clasicismo», **cuando** se busca, **entonces** se reconocen piano, banda y clasicismo, y solo salen obras que tienen las tres.
- **Dado** «cuartets de corda romàntics», **cuando** se busca, **entonces** se reconoce lo mismo que en castellano.
- **Dados** unos filtros que no cumple ninguna obra, **cuando** se busca, **entonces** se dice cuál lo impide y no se enseña otra cosa.
- **Dado** un filtro quitado con un toque, **cuando** se vuelve a buscar, **entonces** esa palabra cuenta otra vez como texto.
- **Dado** un código de faceta inventado, **cuando** llega a la API, **entonces** responde `VALIDATION_ERROR`.
- **Dada** una búsqueda con facetas, **cuando** se mira el log, **entonces** no aparece el texto buscado.

## Fuera de esta spec

- Ánimo («tranquila», «alegre»): lo orienta F-12 con los embeddings, no es una faceta exacta.
- Duración: llega con F-03 y F-07.
- Tonalidad como filtro.
- La época propia de cada obra, a partir de su fecha: exige fijar los años de cada época y tener la fecha, que solo trae Wikidata y no en todas.
- Que la IA convierta frases libres en filtros: ya lo hace F-12 con su frase libre.

## Dependencias nuevas

Ninguna.

## Dudas abiertas

Ninguna.
