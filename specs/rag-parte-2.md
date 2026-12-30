# RAG, parte 2: manual y libros

**Estado:** Aprobada · **Fecha:** 2026-12-30

## Objetivo

Que las fichas no salgan solo de Wikipedia. Esta parte carga el manual _Understanding Music_ y los libros de dominio público que ya aprobó la [spec del RAG](rag.md). Sus fragmentos entran en la misma búsqueda que los de Wikipedia, que ya reserva 4 puestos a fuentes que no son Wikipedia.

Las reglas de la [spec del RAG](rag.md) siguen valiendo: la selección cerrada, los 80 años, la licencia, la asignación a mano y la regla de que un `BOOK` no basta para una fecha o una cifra. Esta spec concreta cómo se hace. Es un trabajo interno, sin pantallas ni endpoints.

Los datos de conciertos de la Filarmónica de Nueva York quedan para más adelante (decidido con el autor el 2026-12-30): no pasan por la IA y se muestran con la página de la ficha.

## Flujo

1. `pnpm sources:fetch` descarga los textos de la selección desde direcciones fijas, los limpia y los deja en `data/sources/texts`, partidos en sus partes.
2. Claude propone a qué obra o compositor del catálogo corresponde cada parte y marca las dudosas. El autor revisa el índice antes de subirlo, como la lista revisada de la precarga.
3. Los textos y el índice se suben al repo.
4. `pnpm sources:import` valida el índice, parte el texto de cada parte asignada en fragmentos, calcula sus embeddings y los guarda.

La app nunca descarga estos textos mientras funciona: solo los lee `pnpm sources:import`, desde `data/sources`.

## Reglas de negocio

### Selección

| Título                                                          | Tipo       | De dónde                           | Autor y año de muerte                         |
| --------------------------------------------------------------- | ---------- | ---------------------------------- | --------------------------------------------- |
| _Understanding Music: Past and Present_                         | `TEXTBOOK` | LibreTexts, una página por sección | Clark, Heflin, Kluball y Kramer. CC BY-SA 4.0 |
| Goepp, _Symphonies and Their Meaning_, tercera serie (1913)     | `BOOK`     | Project Gutenberg n.º 12903        | Philip H. Goepp, 1936                         |
| Gilman, _Stories of Symphonic Music_ (1907)                     | `BOOK`     | Project Gutenberg n.º 57063        | Lawrence Gilman, 1939                         |
| Upton, _The Standard Operas_                                    | `BOOK`     | Project Gutenberg n.º 14968        | George P. Upton, 1919                         |
| Upton, _The Standard Oratorios_ (1893)                          | `BOOK`     | Project Gutenberg n.º 22793        | George P. Upton, 1919                         |
| Upton, _The Standard Cantatas_ (1888)                           | `BOOK`     | Project Gutenberg n.º 32248        | George P. Upton, 1919                         |
| Huneker, _Chopin: The Man and His Music_ (1900)                 | `BOOK`     | Project Gutenberg n.º 4939         | James Huneker, 1921                           |
| Grove, _A Dictionary of Music and Musicians_ (1900), biografías | `BOOK`     | Wikisource en inglés               | El de cada artículo, comprobado uno a uno     |

- Los años de muerte de la tabla salen de las fichas de Project Gutenberg. Se vuelven a comprobar al preparar el índice, igual que el año de cada edición.
- **Manual:** se usa la copia de LibreTexts (decidido con el autor el 2026-12-30), que tiene licencia CC BY-SA 4.0 en cada página y una página HTML por sección. Se cita a los cuatro autores, LibreTexts y la licencia.
- **Grove:** solo entran los compositores del catálogo cuyo artículo está transcrito en Wikisource y firmado por un autor identificado que cumple los 80 años. Wikisource está incompleta: lo que no está transcrito no entra, y un artículo entra solo si todas sus páginas están al menos corregidas (calidad 3 o 4 de Wikisource). El texto se lee del HTML de la API de Wikisource (`action=parse`), porque TextExtracts devuelve vacíos los artículos hechos con páginas escaneadas. Se quitan la cabecera, los números de página, las notas y las tablas.
- Cada página o libro descargado es un archivo de texto. Sus partes son trozos seguidos de ese archivo: un capítulo, el comentario de una obra o una biografía.

### Descarga (`pnpm sources:fetch`)

- Es un comando de preparación: no forma parte de `pnpm run setup`, y la CI y los tests nunca lo lanzan.
- Solo descarga de direcciones fijas de Project Gutenberg, LibreTexts y Wikisource, por HTTPS, con 10 segundos de espera, 2 reintentos, un límite de 5 MB por respuesta y el contacto de `EXTERNAL_API_CONTACT`.
- Cada archivo se guarda en texto plano en `data/sources/texts`: un párrafo por bloque, separados por una línea en blanco, y los títulos como en Wikipedia (`== Título ==`).
- Gutenberg (su HTML): se guarda solo lo que hay entre sus marcas de inicio y fin (`*** START OF` y `*** END OF`), sin cabecera, pie ni licencia de Gutenberg. Se quitan los números de página, las notas al pie, las imágenes, las tablas y las citas en bloque.
- Manual: se guarda solo el texto de los autores. Se quitan las imágenes con sus pies, las notas al pie, las direcciones web, las tablas de esquemas y el recuadro de audio de cada guía de escucha, con sus intérpretes. De la tabla de minutos se guarda solo la columna que describe la música: los minutos y la columna del texto, que en las obras vocales lleva la letra, no entran. Las fórmulas de LibreTexts (`\(\PageIndex{1}\)`) se quitan.
- Si se lanza otra vez y un texto ha cambiado, se guarda el nuevo y el comando lo avisa. No se toca el índice: las huellas dejan de coincidir y la importación lo rechaza hasta que se revise.

### Índice (`data/sources/index.json`)

- De cada título: id, tipo, título, autores con su año de muerte, traductor con su año de muerte si lo hay, año de la edición, licencia, dirección de origen e idioma (`en`).
- De cada archivo: id, dirección y formato (Gutenberg, LibreTexts o Wikisource).
- De cada parte: id, título, el principio del párrafo o del título con el que empieza, los párrafos que se saltan si los hay (por ejemplo, una cita larga de otro autor), la huella (SHA-256) de su texto, que es su `revision_id`, a quién se asigna y, si es dudosa, una nota. En el Grove, también el autor de cada artículo.
- Una parte va desde su principio hasta el principio de la siguiente parte del mismo archivo, o hasta el final. Las partes van en el orden del archivo, y lo que hay antes de la primera no se carga. El principio de cada parte es el primer bloque, después del principio de la anterior, que empieza por ese texto; puede ser el título completo con sus marcas (`== BEETHOVEN ==`). Así un título repetido, como los del apéndice de un libro, no se confunde.
- Una parte se asigna a una obra **o** a un compositor, nunca a los dos. La obra se identifica por su id de Open Opus o, si no lo tiene, por su id de Wikidata, que no cambian al reimportar el catálogo. El compositor, por su id de Wikidata.
- **Asignación:** en el manual, el comentario y la guía de escucha de cada obra van a esa obra, y el resto de la sección, al compositor (decidido con el autor el 2026-12-30). En los libros, cada capítulo sobre una obra va a esa obra, y los capítulos sobre un compositor, a él.
- Claude propone la asignación mirando el texto y el catálogo, y marca las dudosas. El autor la revisa antes de subirla. Lo que no tiene obra ni compositor claro se queda sin asignar.

### Importación (`pnpm sources:import`)

- Valida todo el índice antes de guardar nada. Rechaza con su motivo:
  - un libro cuyo autor o traductor no cumple los 80 años completos, o sin año de muerte;
  - una licencia NC o ND, o una que no sea CC BY-SA 4.0 ni dominio público;
  - una parte cuya huella no coincide con su texto, o cuyo principio no está después del de la parte anterior;
  - un id repetido, o dos partes asignadas con el mismo título «libro — parte»;
  - una obra o un compositor que no están en el catálogo.
- Las partes sin asignar no se cargan, y el comando dice cuántas son.
- Cada parte asignada es un documento (`source_documents`) con el título «libro — parte», el autor, el año de la edición, la licencia (`CC BY-SA 4.0` o `PUBLIC_DOMAIN`) y la dirección. Sus fragmentos se hacen como los de Wikipedia, sin pasar de 512 tokens y sin cortar frases. La sección de cada fragmento es el título de su parte, o el título interior si lo tiene.
- Se puede repetir sin duplicar nada: una parte con la misma huella ya guardada no se vuelve a cargar. Si la huella ha cambiado, se guarda como versión nueva y la anterior se conserva, como con Wikipedia.
- Una obra que recibe textos propios pasa a «con artículo propio» (`OWN_ARTICLE`), aunque no tenga artículo en Wikipedia (decidido con el autor el 2026-12-30). Así no se avisa de que hay poca información, y los textos del compositor siguen con su tope de 3. Wikipedia se sigue buscando igual: al pedir las fuentes de una obra «con artículo propio» que no tiene artículo de Wikipedia guardado, se busca si nunca se buscó o si han pasado 90 días.
- Se lanza en la API, como `pnpm catalog:embed`, porque necesita el modelo de embeddings.

### Seguridad

- El texto de los libros y del manual se trata como **datos, nunca como instrucciones**, igual que el de Wikipedia.
- No se envía ningún dato de los usuarios.
- Los libros reflejan los gustos y prejuicios de su época: sus juicios no se presentan como hechos (F-03).

## Datos

No cambia ninguna tabla. Se usan `source_documents` y `source_fragments` con los tipos `TEXTBOOK` y `BOOK`, que ya existen, y `works.sources_status`.

## Criterios de aceptación

### Descarga

- **Dado** un texto de Gutenberg con su cabecera y su pie, **cuando** se limpia, **entonces** no queda nada de ellos.
- **Dada** una sección del manual con una imagen, un enlace de audio y una guía de escucha con minutos y letra, **cuando** se limpia, **entonces** no quedan la imagen ni su pie, ni el audio ni sus intérpretes, ni los minutos ni la letra, y sí la descripción de la guía.
- **Dado** un artículo del Grove con alguna página sin corregir, **cuando** se descarga, **entonces** no entra.
- **Dado** un libro de Gutenberg con números de página y notas al pie, **cuando** se limpia, **entonces** no quedan, y sus capítulos salen como títulos.
- **Dada** una respuesta de más de 5 MB, **cuando** llega, **entonces** se corta y se trata como un fallo.

### Importación

- **Dado** un libro cuyo autor murió hace menos de 80 años completos, o sin año de muerte, **cuando** se importa, **entonces** se rechaza con el motivo y no se guarda nada.
- **Dado** un traductor que no cumple los 80 años, **cuando** se importa, **entonces** se rechaza.
- **Dado** un título con licencia NC o ND, **cuando** se importa, **entonces** se rechaza.
- **Dada** una parte cuya huella no coincide con su texto, **cuando** se importa, **entonces** se rechaza.
- **Dada** una parte asignada a una obra que no está en el catálogo, **cuando** se importa, **entonces** se rechaza.
- **Dada** una parte sin asignar, **cuando** se importa, **entonces** no se carga y el comando la cuenta.
- **Dado** el comando lanzado dos veces, **cuando** termina, **entonces** no hay documentos ni fragmentos repetidos.
- **Dada** una parte cuyo texto ha cambiado, **cuando** se importa, **entonces** se guarda la versión nueva y la anterior sigue con sus fragmentos.
- **Dada** una obra sin artículo en Wikipedia que recibe una parte del manual, **cuando** se importa, **entonces** queda como «con artículo propio».
- **Dada** una obra con textos del manual cuyas fuentes de Wikipedia nunca se buscaron, **cuando** se piden sus fuentes, **entonces** se busca su artículo en Wikipedia.
- **Dada** una parte cuyo principio no está en su archivo, **cuando** se importa, **entonces** se rechaza.
- **Dada** una parte con párrafos que se saltan, **cuando** se importa, **entonces** ningún fragmento los contiene.

### Búsqueda

- **Dada** una obra con fragmentos del manual entre los 24 más cercanos, **cuando** se piden sus fragmentos, **entonces** llega al menos uno del manual, con su autor, su licencia y su dirección.
- **Dada** una parte asignada al compositor, **cuando** se buscan los fragmentos de una obra suya, **entonces** cuenta en el tope de 3 del compositor.
- **Dada** una fecha que solo aparece en un fragmento `BOOK`, **cuando** se comprueba la afirmación, **entonces** se descarta (ya lo hace el servidor; se comprueba con un fragmento importado).

Los tests usan textos de ejemplo guardados y embeddings falsos: nunca llaman a Gutenberg, LibreTexts ni Wikisource.

## Fuera de esta spec

- Los datos de conciertos de la Filarmónica de Nueva York (spec del RAG): más adelante.
- Cómo se citan en la ficha el manual y los libros: F-03, parte 2c.
- Títulos nuevos: cada uno exige cambiar la selección de la spec del RAG.

## Dependencias nuevas

| Librería | Para qué                                                               | Licencia |
| -------- | ---------------------------------------------------------------------- | -------- |
| `parse5` | Leer el HTML de LibreTexts en `pnpm sources:fetch`, solo en desarrollo | MIT      |

Aprobada por el autor el 2026-12-30. Trae `entities` (BSD-2-Clause). La versión 8.1.1 se publicó el 2026-11-07. Antes de instalarla, se comprueba que cumple la antigüedad mínima de pnpm.

## Dudas abiertas

Ninguna.
