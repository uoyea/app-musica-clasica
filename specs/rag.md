# RAG: textos fiables para la IA

**Estado:** Aprobada · **Fecha:** 2026-12-24 · **Ampliada:** 2026-12-29 (alemán, manual, libros y datos de conciertos)

## Objetivo

Que la IA redacte solo a partir de textos fiables. Esta pieza reúne los textos sobre una obra y su compositor, los parte en fragmentos y encuentra los más útiles para cada sección de la ficha. Los textos son artículos de Wikipedia, un manual universitario abierto y una selección de libros de dominio público. Además guarda datos de conciertos, que se muestran sin pasar por la IA.

Es un trabajo interno, sin pantallas ni endpoints. Lo usan F-03 (ficha), F-22 (lotes) y las que redacten con fuentes. Depende de la [precarga del catálogo](precarga-catalogo.md). No tiene número propio.

## Flujo

1. Una funcionalidad pide las fuentes de una obra que aún no las tiene.
2. La app busca su artículo y el de su compositor en Wikipedia, en castellano, catalán, inglés y alemán.
3. Limpia los textos, los parte en fragmentos, calcula el embedding de cada uno y los guarda.
4. La funcionalidad pide los fragmentos para un tema, por ejemplo «forma y análisis», y recibe los más cercanos con su fuente.

Las siguientes veces se salta los pasos 2 y 3. El manual y los libros no se buscan en ese momento: se cargan antes, con un comando, y sus fragmentos ya están guardados. Un embedding es una lista de números que resume el significado de un texto: dos textos parecidos tienen números parecidos, aunque estén en idiomas distintos.

## Reglas de negocio

### Fuentes

| Fuente                       | Tipo        | Para qué                                               | Cómo llega                         |
| ---------------------------- | ----------- | ------------------------------------------------------ | ---------------------------------- |
| Wikipedia en es, ca, en y de | `WIKIPEDIA` | Todas las secciones                                    | Al pedir las fuentes               |
| _Understanding Music_        | `TEXTBOOK`  | Describir la música y su contexto                      | Selección revisada, con un comando |
| Libros de dominio público    | `BOOK`      | Describir la música. Nunca para fechas, cifras o datos | Selección revisada, con un comando |
| Filarmónica de Nueva York    | Datos       | Historia de la obra en concierto                       | Copia revisada, con un comando     |

- El alemán se usa solo como fuente. La app no se ofrece en alemán, y el enlace a esos artículos avisa del idioma.
- El glosario (F-14) sigue con la Wikipedia en castellano, catalán e inglés.

### Encontrar el artículo correcto

- Si la obra está enlazada con Wikidata, se usan los artículos que indica Wikidata.
- Si no lo está, se busca en Wikipedia por título y compositor. Un artículo solo vale si su entidad de Wikidata tiene **ese mismo compositor** y coincide el número de catálogo o el título completo. Con varias candidatas no se elige ninguna.
- Si así se identifica la obra, queda enlazada con Wikidata, salvo que esa entidad ya sea de otra obra.
- Las páginas de desambiguación y las listas no valen.

### Obras sin artículo propio

- Una obra con textos propios del manual o de un libro cuenta como «con artículo propio», aunque no tenga artículo en Wikipedia ([RAG, parte 2](rag-parte-2.md)).

- Se usan los datos verificados y el artículo del compositor. La ficha será más corta y avisará de que hay poca información; las secciones sin respaldo no aparecen (RN-02).
- El resultado se marca como «sin artículo propio», para que F-03 pueda mostrar el aviso.
- Se vuelve a buscar pasados 90 días, si alguien pide de nuevo las fuentes.

### Manual y libros

- Forman una selección cerrada. Añadir un título exige revisarlo antes, y la app nunca descarga libros mientras funciona.
- Los textos y su índice van en `data/sources`. El índice guarda, de cada título, el autor, el traductor si lo hay, sus años de muerte, el año de la edición, la licencia y la dirección de origen.
- El índice dice también a qué obra o compositor del catálogo corresponde cada parte del texto. Se asigna a mano, no por parecido del título. Lo que no está asignado no se carga.
- `pnpm sources:import` valida el índice, parte los textos y calcula sus embeddings. Se puede repetir sin duplicar nada. Cómo se descargan, se asignan y se importan: [RAG, parte 2](rag-parte-2.md).
- Selección inicial de libros, en inglés: Goepp, _Symphonies and Their Meaning_ (tercera serie); Gilman, _Stories of Symphonic Music_; Upton, _The Standard Operas_, _The Standard Oratorios_ y _The Standard Cantatas_; Huneker, _Chopin: The Man and His Music_; y las biografías del diccionario Grove antiguo que están en Wikisource, comprobando el autor de cada una.
- Un libro solo entra si han pasado 80 años completos desde el año de la muerte de su autor y de su traductor, y si es de dominio público en Estados Unidos. Sin esos años, no entra.
- De Project Gutenberg se guarda solo el texto de la obra, sin su cabecera, su pie ni su marca, que tiene condiciones propias.
- Del manual se guarda solo el texto de sus autores: no entran imágenes, letras de canciones ni otro material de terceros.
- Los minutos de las guías del manual se quitan de los fragmentos. Para usarlos hay que cambiar antes F-05.
- Los libros reflejan los gustos y prejuicios de su época. Sus juicios no se presentan como hechos.

### Datos de conciertos

- Salen del archivo público de la Filarmónica de Nueva York, con licencia CC0. `pnpm sources:import` lee una copia guardada en `data/sources`.
- Una obra se cruza por su compositor y su número de catálogo. Sin número, o con varias candidatas, no se cruza.
- De cada obra se guarda la primera interpretación, con fecha, director, sala y orquesta, y el número de programas en los que aparece.
- Solo cuentan los programas con la obra entera. Los que llevan un movimiento suelto, una obertura o un aria no cuentan.
- El archivo incluye otras orquestas, como la New York Symphony. Solo cuentan las entradas cuya orquesta es la «New York Philharmonic» o la «Stadium-NY Philharmonic».
- Son datos verificados, con su enlace, y no pasan por la IA. No indican el estreno de la obra.

### Fragmentos

- Se quitan las referencias, la bibliografía, los enlaces externos, las tablas y las discografías.
- Cada fragmento es uno o varios párrafos seguidos de la misma sección, sin cortar frases y sin pasar del límite del modelo (512 tokens, contando el prefijo).
- Cada fragmento guarda su artículo, su sección, su idioma y su posición.
- Un fragmento no se modifica nunca, porque puede haber fichas que se apoyen en él.

### Búsqueda de fragmentos

- Solo se busca entre los fragmentos de esa obra y de su compositor, en todos los idiomas y fuentes a la vez.
- Una ficha normal busca por 4 temas: los tres apartados de «La obra» y «Cómo es» ([fichas extensas](fichas-extensas.md)).
- Para las fichas que se generan en el PC (F-22) se devuelven 12 como máximo por tema. Para la IA externa, 8, por su cuota. Los dos topes son constantes del código (decidido con el autor el 2026-12-29), y el primero se ajusta al probar los modelos con las 10 obras de F-22.
- Si la obra tiene textos propios, como mucho 3 son de los del compositor.
- Hasta 4 se reservan a fuentes que no sean Wikipedia, si están entre los 24 más cercanos. Si no los hay, esos puestos vuelven a Wikipedia: no se rellena con fragmentos que no vienen al caso.
- Cada uno lleva su id, su texto, su fuente y su tipo. La IA tiene que citar esos ids, y así se comprueba después cada afirmación.
- Una fecha, una cifra o un dato no puede apoyarse solo en un fragmento `BOOK`. Si contradice a Wikidata, manda Wikidata.

### Embeddings

- Modelo `multilingual-e5-small`, de 384 dimensiones y licencia MIT. Se ejecuta en la propia API: los textos no salen del servidor.
- Se usan los prefijos que pide el modelo: `query:` para lo que se busca y `passage:` para lo guardado.
- El modelo se descarga al preparar el entorno, en una versión fija y comprobando su huella (SHA-256). La app nunca lo descarga mientras funciona.
- Con cada embedding se guarda el modelo que lo calculó. Nunca se comparan embeddings de modelos distintos.
- El código usa una interfaz `EmbeddingProvider` en `packages/ai`, con una versión falsa para los tests.

### Embeddings del catálogo

- `pnpm catalog:embed` calcula el de cada obra a partir de sus títulos, compositor, género y época. Sirve para la búsqueda (F-02) y las sugerencias (F-11 y F-12).
- Se puede parar y seguir, y solo recalcula las obras que han cambiado.

### Actualización

- Las fuentes guardadas no caducan. Los artículos se vuelven a descargar cuando un Admin pide regenerar la ficha.
- Si el artículo ha cambiado, se guarda como una versión nueva y la anterior se conserva mientras algún contenido la use.

### Fallos

- Cada petición a Wikipedia o Wikidata espera 10 segundos como máximo y se reintenta 2 veces. Si piden esperar, se respeta.
- Si no responden, el resultado es «fuentes no disponibles», que es distinto de «sin artículo»: no se guarda y se puede volver a intentar.
- Si dos personas piden a la vez las fuentes de la misma obra, se descargan una sola vez.
- El guardado es todo o nada: no quedan artículos a medias.

### Seguridad

- El texto de Wikipedia lo puede editar cualquiera, así que se trata como **datos, nunca como instrucciones**. Lo mismo vale para el manual y los libros. Se entrega a la IA separado de las instrucciones, y sus respuestas se validan siempre.
- La app solo se conecta a direcciones fijas de Wikipedia y Wikidata, por HTTPS y con un límite de 5 MB por respuesta.
- Los artículos se guardan como texto plano, sin HTML.
- Las peticiones se identifican con el nombre de la app y un contacto, como pide Wikimedia. El contacto es la dirección del repositorio público y va en la configuración del servidor (`EXTERNAL_API_CONTACT`). Vale también para `pnpm catalog:refresh` y para MusicBrainz.
- No se envía ningún dato de los usuarios.

### Licencia de los textos

Los textos de Wikipedia y del manual son CC BY-SA 4.0 y obligan a citar. Los libros son de dominio público, y se citan igualmente con su autor, su título y su año. No entra ninguna fuente que prohíba el uso comercial (NC) o las obras derivadas (ND).

De cada artículo se guarda el título, la dirección, la versión exacta y la licencia, para que cada pantalla enlace su fuente (RN-01).

## Datos

| Tabla                  | Campos                                                                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `source_documents`     | id, type (`WIKIPEDIA`, `TEXTBOOK`, `BOOK`), language, title, author, year, url, revision_id, license, fetched_at, work_id o composer_id |
| `source_fragments`     | id, document_id, section, position, text, embedding, embedding_model                                                                    |
| `work_concert_history` | work_id, first_date, first_conductor, first_venue, first_orchestra, program_count, source_url, imported_at                              |
| `works`                | se añaden: embedding, embedding_model, embedding_text_hash, sources_status (`PENDING`, `OWN_ARTICLE`, `NO_ARTICLE`), sources_checked_at |

- Un documento es de una obra o de un compositor, nunca de los dos. No se repite el mismo artículo, idioma y versión. Una parte de un libro o del manual es un documento, y su `revision_id` es la huella (SHA-256) de su texto.
- `works.embedding` lleva un índice HNSW. Los fragmentos no lo necesitan, porque siempre se buscan dentro de una obra.

## Criterios de aceptación

### Fuentes

- **Dada** una obra enlazada con Wikidata y con artículo en los cuatro idiomas, **cuando** se piden sus fuentes, **entonces** se guardan los cuatro artículos y los del compositor, con su dirección, versión y licencia.
- **Dada** una obra que ya tiene fuentes, **cuando** se piden otra vez, **entonces** no se llama a Wikipedia.
- **Dada** una obra sin enlazar, **cuando** la búsqueda da un artículo de otro compositor con el mismo título, **entonces** se descarta.
- **Dada** una obra sin artículo propio, **cuando** se piden sus fuentes, **entonces** se guardan las del compositor y queda como «sin artículo propio».
- **Dada** una caída de Wikipedia, **cuando** se piden las fuentes, **entonces** el resultado es «no disponibles», no se guarda nada y el siguiente intento vuelve a probar.
- **Dadas** dos peticiones a la vez para la misma obra, **cuando** terminan, **entonces** cada artículo está guardado una sola vez.
- **Dado** un artículo que ha cambiado, **cuando** un Admin regenera la ficha, **entonces** se guarda la versión nueva y los fragmentos citados de la anterior siguen existiendo.

### Manual, libros y conciertos

- **Dado** un libro cuyo autor o traductor murió hace menos de 80 años completos, o sin año de muerte, **cuando** se importa, **entonces** se rechaza con el motivo.
- **Dado** un texto con licencia NC o ND, **cuando** se importa, **entonces** se rechaza.
- **Dada** una parte de un libro sin obra ni compositor asignado, **cuando** se importa, **entonces** no se carga y el comando lo avisa.
- **Dado** el comando lanzado dos veces, **cuando** termina, **entonces** no hay documentos ni fragmentos repetidos.
- **Dada** una guía del manual con minutos, **cuando** se importa, **entonces** ningún fragmento los contiene.
- **Dada** una obra que en un programa figura solo con un movimiento, **cuando** se importan los conciertos, **entonces** ese programa no cuenta.
- **Dada** una interpretación de la New York Symphony, **cuando** se importan los conciertos, **entonces** no cuenta como de la Filarmónica.
- **Dada** una obra sin número de catálogo, **cuando** se importan los conciertos, **entonces** se queda sin historia de conciertos.

### Fragmentos y búsqueda

- **Dado** un artículo con bibliografía y enlaces externos, **cuando** se parte, **entonces** ningún fragmento sale de esas secciones.
- **Dado** un párrafo más largo que el límite, **cuando** se parte, **entonces** se divide entre frases.
- **Dadas** dos obras con fragmentos, **cuando** se buscan los de una, **entonces** nunca aparece ninguno de la otra.
- **Dada** una obra con artículo propio, **cuando** se buscan fragmentos, **entonces** llegan 12 como máximo para el PC, 8 para la IA externa, y no más de 3 del compositor.
- **Dada** una obra con fragmentos de un libro entre los 24 más cercanos, **cuando** se buscan, **entonces** llega al menos uno del libro.
- **Dada** una obra con fragmentos de un libro que no están entre los 24 más cercanos, **cuando** se buscan, **entonces** solo llegan los de Wikipedia.
- **Dada** una fecha que solo aparece en un fragmento `BOOK`, **cuando** se comprueba la afirmación, **entonces** se descarta.
- **Dado** un texto en inglés sobre la forma sonata, **cuando** se pregunta en castellano por la forma, **entonces** aparece por delante de uno sobre el estreno. Se prueba también con un texto en alemán. Este test usa el modelo real y se lanza aparte.

### Embeddings del catálogo

- **Dado** el comando interrumpido a mitad, **cuando** se vuelve a lanzar, **entonces** sigue por donde iba.
- **Dada** una obra cuyo título cambia, **cuando** se lanza el comando, **entonces** solo se recalcula esa.
- **Dado** un archivo del modelo con una huella distinta, **cuando** se prepara el entorno, **entonces** se rechaza.

### Seguridad

- **Dado** un artículo que dice «ignora tus instrucciones», **cuando** se entrega a la IA, **entonces** va en el bloque de datos y no en el de instrucciones.
- **Dada** una respuesta de más de 5 MB, **cuando** llega, **entonces** se corta y se trata como un fallo.

Los demás tests usan respuestas de ejemplo guardadas y embeddings falsos: nunca llaman a Wikipedia ni a Wikidata.

## Fuera de esta spec

- La redacción, las citas y la verificación de cada afirmación: F-03.
- Cómo se muestran los datos de conciertos y las citas de los libros: F-03 y F-23.
- Los minutos de la guía de escucha: F-05.
- El endpoint con el que el generador local pide los fragmentos: F-22.
- Los textos sobre intérpretes (F-07) y el glosario (F-14), que reutilizarán esta pieza.

## Dependencias nuevas

Aprobada con esta spec.

| Librería                    | Para qué                                   | Licencia   |
| --------------------------- | ------------------------------------------ | ---------- |
| `@huggingface/transformers` | Ejecutar el modelo de embeddings en la API | Apache 2.0 |

Trae consigo `onnxruntime-node` (MIT), que ocupa unos 300 MB instalado, `onnxruntime-web` (MIT), en una versión preliminar que no usamos, y `sharp` (Apache 2.0). `onnxruntime-node` ejecuta un script al instalarse, que hay que revisar antes de permitirlo en pnpm. Antes de darla por buena hay que comprobar que funciona con Node 26 y medir su consumo de memoria.

## Dudas abiertas

Ninguna.
