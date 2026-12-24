# RAG: textos fiables para la IA

**Estado:** Borrador, pendiente de aprobación · **Fecha:** 2026-12-24

## Objetivo

Que la IA redacte solo a partir de textos fiables. Esta pieza reúne los artículos de Wikipedia sobre una obra y su compositor, los parte en fragmentos y encuentra los más útiles para cada sección de la ficha.

Es un trabajo interno, sin pantallas ni endpoints. Lo usan F-03 (ficha), F-22 (lotes) y las que redacten con fuentes. Depende de la [precarga del catálogo](precarga-catalogo.md). No tiene número propio.

## Flujo

1. Una funcionalidad pide las fuentes de una obra que aún no las tiene.
2. La app busca su artículo y el de su compositor en Wikipedia, en castellano, catalán e inglés.
3. Limpia los textos, los parte en fragmentos, calcula el embedding de cada uno y los guarda.
4. La funcionalidad pide los fragmentos para un tema, por ejemplo «forma y análisis», y recibe los más cercanos con su fuente.

Las siguientes veces se salta los pasos 2 y 3. Un embedding es una lista de números que resume el significado de un texto: dos textos parecidos tienen números parecidos, aunque estén en idiomas distintos.

## Reglas de negocio

### Encontrar el artículo correcto

- Si la obra está enlazada con Wikidata, se usan los artículos que indica Wikidata.
- Si no lo está, se busca en Wikipedia por título y compositor. Un artículo solo vale si su entidad de Wikidata tiene **ese mismo compositor** y coincide el número de catálogo o el título completo. Con varias candidatas no se elige ninguna.
- Si así se identifica la obra, queda enlazada con Wikidata, salvo que esa entidad ya sea de otra obra.
- Las páginas de desambiguación y las listas no valen.

### Obras sin artículo propio

- Se usan los datos verificados y el artículo del compositor. La ficha será más corta y avisará de que hay poca información; las secciones sin respaldo no aparecen (RN-02).
- El resultado se marca como «sin artículo propio», para que F-03 pueda mostrar el aviso.
- Se vuelve a buscar pasados 90 días, si alguien pide de nuevo las fuentes.

### Fragmentos

- Se quitan las referencias, la bibliografía, los enlaces externos, las tablas y las discografías.
- Cada fragmento es uno o varios párrafos seguidos de la misma sección, sin cortar frases y sin pasar del límite del modelo (512 tokens, contando el prefijo).
- Cada fragmento guarda su artículo, su sección, su idioma y su posición.
- Un fragmento no se modifica nunca, porque puede haber fichas que se apoyen en él.

### Búsqueda de fragmentos

- Solo se busca entre los fragmentos de esa obra y de su compositor, en los tres idiomas a la vez.
- Se devuelven 8 como máximo. Si la obra tiene artículo propio, como mucho 3 son del artículo del compositor.
- Cada uno lleva su id, su texto y su fuente. La IA tiene que citar esos ids, y así se comprueba después cada afirmación.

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

- Las fuentes guardadas no caducan. Se vuelven a descargar cuando un Admin pide regenerar la ficha.
- Si el artículo ha cambiado, se guarda como una versión nueva y la anterior se conserva mientras algún contenido la use.

### Fallos

- Cada petición a Wikipedia o Wikidata espera 10 segundos como máximo y se reintenta 2 veces. Si piden esperar, se respeta.
- Si no responden, el resultado es «fuentes no disponibles», que es distinto de «sin artículo»: no se guarda y se puede volver a intentar.
- Si dos personas piden a la vez las fuentes de la misma obra, se descargan una sola vez.
- El guardado es todo o nada: no quedan artículos a medias.

### Seguridad

- El texto de Wikipedia lo puede editar cualquiera, así que se trata como **datos, nunca como instrucciones**. Se entrega a la IA separado de las instrucciones, y sus respuestas se validan siempre.
- La app solo se conecta a direcciones fijas de Wikipedia y Wikidata, por HTTPS y con un límite de 5 MB por respuesta.
- Los artículos se guardan como texto plano, sin HTML.
- Las peticiones se identifican con el nombre de la app y un contacto, como pide Wikimedia. El contacto es la dirección del repositorio público y va en la configuración del servidor (`EXTERNAL_API_CONTACT`). Vale también para `pnpm catalog:refresh` y para MusicBrainz.
- No se envía ningún dato de los usuarios.

### Licencia de los textos

Los textos de Wikipedia son CC BY-SA 4.0 y obligan a citar. De cada artículo se guarda el título, la dirección, la versión exacta y la licencia, para que cada pantalla enlace su fuente (RN-01).

## Datos

| Tabla              | Campos                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `source_documents` | id, type (`WIKIPEDIA`), language, title, url, revision_id, license, fetched_at, work_id o composer_id                                   |
| `source_fragments` | id, document_id, section, position, text, embedding, embedding_model                                                                    |
| `works`            | se añaden: embedding, embedding_model, embedding_text_hash, sources_status (`PENDING`, `OWN_ARTICLE`, `NO_ARTICLE`), sources_checked_at |

- Un documento es de una obra o de un compositor, nunca de los dos. No se repite el mismo artículo, idioma y versión.
- `works.embedding` lleva un índice HNSW. Los fragmentos no lo necesitan, porque siempre se buscan dentro de una obra.

## Criterios de aceptación

### Fuentes

- **Dada** una obra enlazada con Wikidata y con artículo en los tres idiomas, **cuando** se piden sus fuentes, **entonces** se guardan los tres artículos y los del compositor, con su dirección, versión y licencia.
- **Dada** una obra que ya tiene fuentes, **cuando** se piden otra vez, **entonces** no se llama a Wikipedia.
- **Dada** una obra sin enlazar, **cuando** la búsqueda da un artículo de otro compositor con el mismo título, **entonces** se descarta.
- **Dada** una obra sin artículo propio, **cuando** se piden sus fuentes, **entonces** se guardan las del compositor y queda como «sin artículo propio».
- **Dada** una caída de Wikipedia, **cuando** se piden las fuentes, **entonces** el resultado es «no disponibles», no se guarda nada y el siguiente intento vuelve a probar.
- **Dadas** dos peticiones a la vez para la misma obra, **cuando** terminan, **entonces** cada artículo está guardado una sola vez.
- **Dado** un artículo que ha cambiado, **cuando** un Admin regenera la ficha, **entonces** se guarda la versión nueva y los fragmentos citados de la anterior siguen existiendo.

### Fragmentos y búsqueda

- **Dado** un artículo con bibliografía y enlaces externos, **cuando** se parte, **entonces** ningún fragmento sale de esas secciones.
- **Dado** un párrafo más largo que el límite, **cuando** se parte, **entonces** se divide entre frases.
- **Dadas** dos obras con fragmentos, **cuando** se buscan los de una, **entonces** nunca aparece ninguno de la otra.
- **Dada** una obra con artículo propio, **cuando** se buscan fragmentos, **entonces** llegan 8 como máximo y no más de 3 del compositor.
- **Dado** un texto en inglés sobre la forma sonata, **cuando** se pregunta en castellano por la forma, **entonces** aparece por delante de uno sobre el estreno. Este test usa el modelo real y se lanza aparte.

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
- El endpoint con el que el generador local pide los fragmentos: F-22.
- Los textos sobre intérpretes (F-07) y el glosario (F-14), que reutilizarán esta pieza.

## Dependencias nuevas

Pendientes de aprobar con esta spec.

| Librería                    | Para qué                                   | Licencia   |
| --------------------------- | ------------------------------------------ | ---------- |
| `@huggingface/transformers` | Ejecutar el modelo de embeddings en la API | Apache 2.0 |

Trae consigo `onnxruntime-node` (MIT), que ocupa unos 300 MB instalado, `onnxruntime-web` (MIT), en una versión preliminar que no usamos, y `sharp` (Apache 2.0). `onnxruntime-node` ejecuta un script al instalarse, que hay que revisar antes de permitirlo en pnpm. Antes de darla por buena hay que comprobar que funciona con Node 26 y medir su consumo de memoria.

## Dudas abiertas

Ninguna.
