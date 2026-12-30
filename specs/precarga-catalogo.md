# Precarga del catálogo

**Estado:** Aprobada · **Fecha:** 2026-12-24 · **Ampliada:** 2026-12-28 (plantilla y formas nuevas en las reglas de títulos)

## Objetivo

Que la app conozca desde el primer día miles de obras y sus compositores, con títulos en castellano y catalán y el retrato de los compositores, para que casi cualquier búsqueda encuentre la obra al momento.

Es un trabajo interno, sin pantallas. No tiene número propio: es la base de F-02 (búsqueda), F-03 (ficha) y F-22 (lotes).

## Flujo

Son tres comandos, que lanza quien mantiene la app:

1. `pnpm catalog:match-composers` propone el elemento de Wikidata de cada compositor de Open Opus y lo guarda en una lista del repositorio, que se revisa a mano. Solo se usa la primera vez y cuando Open Opus añade compositores.
2. `pnpm catalog:refresh` descarga los datos de Open Opus y Wikidata, y los retratos de Wikimedia Commons, y los guarda en una copia dentro del repositorio. Solo se usa para crear la copia o renovarla.
3. `pnpm catalog:import` lee esa copia y la guarda en PostgreSQL, sin conectarse a internet. Se lanza una vez en cada entorno, y otra cuando la copia cambia.

Al terminar, cada comando muestra un resumen: añadidos, actualizados, sin cambios y descartados, con el motivo de cada descarte.

## Reglas de negocio

### Qué se carga

- Todo Open Opus: hoy, 220 compositores y 24.975 obras.
- Una lista propia de 30 compositores que no están en Open Opus, con las obras que Wikidata tenga de ellos. Está en un archivo del repositorio y se puede ampliar.
- Las obras que Open Opus marca como populares o recomendadas (hoy, 1.271) quedan como **destacadas**. Son las primeras para las que se generará ficha en F-22.

La lista propia:

- **España:** Eduard Toldrà, Robert Gerhard, Ruperto Chapí, Amadeu Vives, Xavier Montsalvatge, Pau Casals, Joaquín Turina, Federico Moreno Torroba, Frederic Mompou, Vicente Martín y Soler, Francisco Tárrega, Pablo de Sarasate, Francisco Asenjo Barbieri, Matilde Salvador, Juan Crisóstomo Arriaga, Antonio Soler y Óscar Esplá.
- **Compositoras:** Kaija Saariaho, Germaine Tailleferre, Louise Farrenc, Amy Beach, Florence Price, Clara Schumann, Lili Boulanger, Ethel Smyth, Hildegard von Bingen, Cécile Chaminade, Fanny Mendelssohn, Élisabeth Jacquet de La Guerre y Barbara Strozzi.

### Identidad y duplicados

- Wikidata no guarda el id de Open Opus. Por eso el elemento de Wikidata de cada compositor de Open Opus está en una **lista revisada** del repositorio, y `catalog:refresh` solo usa esa lista.
- `catalog:match-composers` busca en Wikidata personas que sean compositoras, con el mismo nombre y los mismos años de nacimiento y de muerte. Solo propone una si es la única candidata. Los que tienen varias candidatas o ninguna quedan marcados para revisar a mano.
- Volver a lanzarlo añade los compositores nuevos y nunca cambia los que ya están en la lista.
- Un compositor sin elemento de Wikidata en la lista entra igual, pero sin retrato, con su nombre original y con todas sus obras sin enlazar.
- Los 30 compositores de la lista propia ya se identifican por su id de Wikidata.
- Cada compositor y cada obra se reconoce por su id de Open Opus o de Wikidata. Repetir la carga nunca duplica (RN-07).
- Una obra de Open Opus se enlaza con Wikidata solo si coincide el compositor y, además, el número de catálogo (op., BWV, K.…) o el título completo, y hay **una única** candidata.
- Si hay varias candidatas, o dos obras de Open Opus apuntan a la misma de Wikidata, no se enlaza ninguna. Es mejor una obra sin enlazar que una mal enlazada.
- La carga nunca borra obras ni compositores, aunque desaparezcan de la copia: puede haber fichas o escuchas que dependan de ellos. El resumen los menciona.

### Títulos y nombres

El título en cada idioma sale de la primera opción que exista:

1. Reglas fijas, para los títulos formularios: «Symphony no. 5 in C sharp minor» pasa a «Sinfonía n.º 5 en do sostenido menor» y «Simfonia núm. 5 en do sostingut menor».
2. El nombre en Wikidata, si la obra está enlazada.
3. El título original, tal cual.

Las reglas van primero porque dan el título completo y siempre con el mismo formato, y en los títulos formularios Wikidata suele quedarse corto: «Sinfonía n.º 6» frente a «Sinfonía n.º 6 en fa mayor, op. 68, "Pastoral"». En los títulos con nombre propio, como «Art of the Fugue», las reglas no se aplican y se usa Wikidata.

- Si el nombre de Wikidata acaba con un paréntesis que solo lleva el nombre del compositor, se quita: «Simfonia núm. 6 (Beethoven)» queda «Simfonia núm. 6». Se compara con su nombre en los tres idiomas, sin distinguir acentos ni mayúsculas, porque Wikidata lo escribe a veces transliterado: «(Rajmáninov)», «(Xostakóvitx)». Cualquier otro paréntesis se conserva, como «(ópera)» u «(Op. 107)».
- Las reglas solo se aplican si entienden el título **entero**. Nunca queda un título a medio traducir. Los apodos entre comillas se conservan como vienen.
- Las reglas entienden también la **plantilla**, escrita con «for»:
  - Pegada a la forma: «Sonata for violin and piano» pasa a «Sonata para violín y piano» y «Sonata per a violí i piano».
  - Como añadido tras una coma, aunque ocupe varias: «Concerto in B minor, for violin, strings and continuo, TWV.51:h2» pasa a «Concierto en si menor, para violín, cuerdas y continuo, TWV.51:h2» y «Concert en si menor, per a violí, corda i continu, TWV.51:h2».
  - Se traduce palabra a palabra con una lista cerrada. Con una sola palabra fuera de la lista, el título entero se queda como estaba.
  - La lista: los instrumentos de las reglas, más arpa, laúd, contrabajo (_double bass_), viola da gamba, violone, trombón, timbales y armonio, en singular y en plural; las voces (voz, soprano, mezzosoprano, contralto, tenor, barítono, bajo y solistas); y los conjuntos (coro, coro masculino, femenino o mixto, orquesta, orquesta de cuerda, orquesta de cámara, conjunto de cámara, cuarteto de cuerda, cuerdas, continuo, instrumentos y percusión).
  - Los números se quedan en cifras: «for 2 pianos» pasa a «para 2 pianos».
  - «Solo» va detrás del instrumento y concuerda con él: «for solo violin» pasa a «para violín solo» y «per a violí sol», y «for solo flute», a «para flauta sola» y «per a flauta sola».
  - «Piano 4-hands» pasa a «piano a cuatro manos» y «piano a quatre mans».
  - «And» pasa a «y» (o «e» delante de i- o hi-) y a «i». «Or» pasa a «o» (o «u» delante de o- o ho-) y a «o». La coma de delante de «and» se quita.
- Formas que se añaden a las reglas:

  | Inglés                 | Castellano                  | Catalán                   |
  | ---------------------- | --------------------------- | ------------------------- |
  | Chamber Concerto       | Concierto de cámara         | Concert de cambra         |
  | Double Violin Concerto | Concierto para dos violines | Concert per a dos violins |
  | Symphonie concertante  | Sinfonía concertante        | Simfonia concertant       |
  | Concertino             | Concertino                  | Concertino                |
  | Capriccio              | Capriccio                   | Capriccio                 |
  | Sinfonietta            | Sinfonietta                 | Sinfonietta               |
  | Berceuse               | Berceuse                    | Berceuse                  |
  | Pastorale              | Pastoral                    | Pastoral                  |
  | Notturno               | Notturno                    | Notturno                  |
  | Pavan                  | Pavana                      | Pavana                    |
  | Galliard               | Gallarda                    | Gallarda                  |
  | Pavan and Galliard     | Pavana y gallarda           | Pavana i gallarda         |
  | Duo, Duet              | Dúo                         | Duo                       |
  | Music                  | Música                      | Música                    |

- La IA no traduce títulos.
- Siempre se guardan el título original y de dónde sale cada traducción.
- Los nombres de los compositores siguen los pasos 2 y 3.
- Si un Admin corrige un título, las cargas siguientes lo respetan. La pantalla para corregirlos no es de esta spec.

### Retratos

- El retrato de cada compositor es el que indica Wikidata, descargado de Wikimedia Commons en un tamaño reducido, de unos 500 píxeles de ancho. Hoy tienen uno con licencia válida al menos 235 de los 250.
- Solo entran imágenes de dominio público o con una licencia que permita el uso comercial: CC0, CC BY o CC BY-SA (RN-23). Cualquier otra, o una imagen sin licencia clara, se descarta.
- De cada retrato se guarda el autor, la licencia, el enlace a la licencia y el enlace al original. La app muestra ese crédito junto a la imagen.
- **Revisión a mano:** una imagen de dominio público de un compositor muerto en 1900 o después, vivo o sin fecha de muerte conocida no se usa hasta que alguien la aprueba en la lista de retratos del repositorio. Puede ser de dominio público en Estados Unidos y no en España.
- Sin retrato, o mientras está pendiente de revisar, se muestran las iniciales.
- Los retratos los sirve la propia app: el navegador del visitante nunca se conecta a Wikimedia.
- Se comprueba que cada archivo descargado es de verdad una imagen JPEG, PNG o WebP y que no pasa de 1 MB.
- En la lista se puede cambiar o quitar el retrato de un compositor, por ejemplo si su autor lo pide.

### Validación y fallos

- La copia se valida con Zod al crearla y al leerla. Una obra con datos no válidos se descarta y las demás siguen.
- Si se descarta más del 1 % de las obras, no se guarda nada: es señal de que el formato ha cambiado.
- La carga es todo o nada: si falla a medias, la base de datos se queda como estaba.
- De las fechas de Open Opus se guarda solo el año, porque vienen siempre con el 1 de enero.
- Al renovar la copia, se respetan los límites de peticiones de Wikidata y, si algo falla, la copia anterior se queda intacta.

### Fuentes

- Open Opus declara sus datos de [dominio público](https://openopus.org), y los de Wikidata son [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing). Por eso la copia puede estar en un repositorio público.
- No se usan los retratos de Open Opus, porque no indica su autor ni su origen.
- Los retratos tienen cada uno su licencia, que se guarda con ellos y se respeta en el repositorio.
- La copia guarda su fecha de descarga.
- Las peticiones a Wikidata y Commons se identifican con un User-Agent que lleva un contacto, como piden las normas de Wikimedia. El contacto va en la variable `EXTERNAL_API_CONTACT` de `.env` (antes `CATALOG_CONTACT`; la comparte con el [RAG](rag.md)), nunca en el código: una URL o un correo. Sin ella, `catalog:refresh` y `catalog:match-composers` no arrancan.

## Datos

| Tabla       | Campos                                                                                                                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `composers` | id, open_opus_id, wikidata_id, name, name_es, name_ca, birth_year, death_year, epoch, portrait_file, portrait_author, portrait_license, portrait_license_url, portrait_source_url, created_at, updated_at |
| `works`     | id, composer_id, open_opus_id, wikidata_id, title, subtitle, title_es, title_es_source, title_ca, title_ca_source, genre, is_featured, created_at, updated_at                                             |

- `open_opus_id` y `wikidata_id` son únicos y al menos uno está relleno.
- El origen de un título es `WIKIDATA`, `RULES`, `ORIGINAL` o `MANUAL`.
- Época y género son los de Open Opus. En las obras que vienen solo de Wikidata pueden quedar vacíos.

## Criterios de aceptación

### Carga

- **Dada** una base de datos vacía, **cuando** se lanza la carga, **entonces** quedan guardados los compositores y obras de la copia y el resumen da sus cifras.
- **Dada** una carga ya hecha, **cuando** se repite con la misma copia, **entonces** no se añade ni cambia nada.
- **Dada** una copia con un título cambiado, **cuando** se repite la carga, **entonces** esa obra se actualiza y conserva su id.
- **Dado** un título corregido por un Admin, **cuando** se repite la carga, **entonces** la corrección se mantiene.
- **Dada** una obra que ya no está en la copia, **cuando** se repite la carga, **entonces** sigue en la base de datos y el resumen la menciona.
- **Dada** una obra sin título entre 1.000 válidas, **cuando** se carga, **entonces** se descarta con su motivo y entran las demás.
- **Dado** un 2 % de obras no válidas, **cuando** se carga, **entonces** no se guarda nada y el comando termina con error.
- **Dado** un fallo de la base de datos a mitad, **cuando** ocurre, **entonces** no queda nada a medias.
- **Dado** un equipo sin internet, **cuando** se lanza la carga, **entonces** funciona.

### Enlace con Wikidata

- **Dado** un compositor con una única candidata en Wikidata con su nombre y sus años, **cuando** se propone la lista, **entonces** queda enlazado.
- **Dado** un compositor con dos candidatas o ninguna, **cuando** se propone la lista, **entonces** queda sin enlazar y marcado para revisar.
- **Dado** un compositor corregido a mano en la lista, **cuando** se vuelve a proponer, **entonces** se conserva la corrección.
- **Dado** un compositor sin elemento de Wikidata en la lista, **cuando** se carga, **entonces** entra sin retrato, con su nombre original y sus obras sin enlazar.
- **Dada** una obra con el mismo compositor y número de catálogo que una única obra de Wikidata, **cuando** se crea la copia, **entonces** quedan enlazadas.
- **Dada** una obra con dos candidatas, **cuando** se crea la copia, **entonces** queda sin enlazar.
- **Dado** el mismo número de opus en dos compositores distintos, **cuando** se crea la copia, **entonces** no se mezclan.

### Títulos

- **Dada** una obra enlazada «Symphony no. 6 in F major, op. 68, "Pastoral"» con el nombre «Sinfonía n.º 6» en Wikidata, **cuando** se crea la copia, **entonces** se guarda el de las reglas: «Sinfonía n.º 6 en fa mayor, op. 68, "Pastoral"».
- **Dada** una obra enlazada con un título que las reglas no entienden y con nombre en castellano pero no en catalán, **cuando** se crea la copia, **entonces** el castellano sale de Wikidata y el catalán es el original.
- **Dado** «Symphony no. 5 in C sharp minor» sin enlazar, **cuando** se carga, **entonces** se guarda «Sinfonía n.º 5 en do sostenido menor» y «Simfonia núm. 5 en do sostingut menor».
- **Dada** una obra enlazada con un título que las reglas no entienden y cuyo nombre en catalán en Wikidata es «Simfonia núm. 6 (Beethoven)», **cuando** se crea la copia, **entonces** se guarda «Simfonia núm. 6».
- **Dada** una obra enlazada cuyo nombre en Wikidata es «The Juniper Tree (ópera)», **cuando** se crea la copia, **entonces** se guarda igual.
- **Dado** «Turandot» sin enlazar, **cuando** se carga, **entonces** se queda igual en los dos idiomas.
- **Dado** un título que las reglas entienden solo en parte, **cuando** se carga, **entonces** se guarda el original completo.

### Retratos

- **Dado** un retrato con licencia CC BY-SA, **cuando** se crea la copia, **entonces** se guarda con su autor, su licencia y sus enlaces.
- **Dado** un retrato con una licencia que no permite el uso comercial, o sin licencia, **cuando** se crea la copia, **entonces** se descarta con su motivo.
- **Dado** un retrato de dominio público de un compositor muerto en 1950, **cuando** se carga sin aprobar, **entonces** el compositor queda sin retrato y el resumen lo menciona como pendiente.
- **Dado** ese mismo retrato aprobado en la lista, **cuando** se repite la carga, **entonces** el compositor lo tiene.
- **Dado** un archivo que dice ser una imagen y no lo es, **cuando** se crea la copia, **entonces** se descarta.
- **Dado** un compositor sin retrato, **cuando** se carga, **entonces** entra igualmente.

### Renovación de la copia

- **Dado** un fallo de red a mitad, **cuando** se renueva la copia, **entonces** la anterior no cambia.

Los tests usan copias pequeñas de ejemplo y nunca llaman a Open Opus, Wikidata ni Commons.

## Fuera de esta spec

- Buscar en el catálogo y añadir obras a demanda desde Wikidata: F-02.
- Los embeddings de las obras: spec del RAG, que los calculará sobre este catálogo.
- Movimientos, año, plantilla y duración de las obras: F-03.
- La pantalla para corregir títulos.
- Dónde se ven los retratos y su crédito: las specs de cada pantalla (F-03 y las demás), que cumplen las reglas de esta.

## Dependencias nuevas

Ninguna.

## Dudas abiertas

Ninguna.
