# 0011: Fuentes del RAG y modelo de embeddings

**Estado:** Aceptado · **Fecha:** 2026-12-29

## Contexto

La [spec del RAG](../../specs/rag.md) pide los artículos de Wikipedia de cada obra y de su compositor en cuatro idiomas, en texto plano, partidos en fragmentos y con el embedding de `multilingual-e5-small` calculado en la propia API. Quedaban por concretar cómo leer los artículos, qué conversión del modelo usar y cómo llega el modelo a la máquina.

## Decisión

- **Texto de los artículos:** la extensión TextExtracts de MediaWiki (`prop=extracts&explaintext=1`), con la versión, el elemento de Wikidata y la marca de desambiguación en la misma petición. Ya quita el HTML y las tablas. Su documentación avisa de que no se mantiene activamente y de que puede dejar marcas de cita: se quitan al trocear. Si deja de funcionar, la alternativa es el HTML de Parsoid limpiado en la API.
- **Secciones que no entran:** referencias, notas, fuentes, bibliografía, lecturas, enlaces externos, «véase también» y discografías, en los cuatro idiomas, con sus subsecciones.
- **Artículo correcto:** se usa el enlace de Wikidata a cada Wikipedia. Si una redirección lleva al artículo de otro elemento, o es una desambiguación, se descarta. Una obra sin enlazar se busca en la Wikipedia en inglés por «título compositor» y solo se enlaza con las reglas de la precarga: mismo compositor, mismo número de catálogo o título completo en inglés, una sola candidata y que no sea ya de otra obra.
- **Versiones:** la búsqueda usa la última versión leída de cada artículo. Las anteriores se conservan con sus fragmentos.
- **Modelo:** la conversión oficial de `intfloat/multilingual-e5-small` (MIT) en fp32, con la revisión fijada y la huella SHA-256 de cada archivo. Se descartó la conversión q8 de Xenova: ocupa menos (113 MB frente a 449 MB) y da el mismo orden en las pruebas, pero su repositorio no declara licencia.
- **Descarga:** `pnpm models:fetch` la deja en `models/`, fuera de git. No forma parte de `pnpm run setup`, porque la CI no necesita el modelo: sus tests usan `FakeEmbeddingProvider`. La API solo carga el modelo desde esa carpeta y nunca lo descarga. Si falta, arranca igual, avisa en el log y las fuentes dan «no disponible».
- **Script de instalación de `onnxruntime-node`:** queda bloqueado en `allowBuilds`. Solo descarga los binarios de CUDA en Linux x64, que no usamos.

## Consecuencias

- Calcular los embeddings en CPU es lo más lento. Medido en el PC del autor el 2026-12-29: `pnpm catalog:embed` hace las 25.685 obras en 258 s, y las fuentes de la Quinta de Beethoven con las de su compositor (8 artículos, 437 fragmentos) tardan 52 s la primera vez. Las siguientes obras del mismo compositor ya no recalculan las suyas.
- El modelo ocupa unos 700 MB de memoria en la API mientras está cargado. Se carga la primera vez que se usa.
- El despliegue tiene que lanzar `pnpm models:fetch` y conservar la carpeta `models/`.
- `EXTERNAL_API_CONTACT` sustituye a `CATALOG_CONTACT`: lo usan la API y los comandos del catálogo, y la API no arranca sin él.
