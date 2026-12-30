# Estado del proyecto

Nota de traspaso entre sesiones. Se actualiza al cerrar cada bloque de trabajo.

**Última actualización:** 2026-12-30

## Hecho

- Esqueleto del monorepo: web (Next.js, PWA, castellano y catalán), API (NestJS, Prisma, PostgreSQL con pgvector), generador local y paquetes `schemas` y `ai`.
- Tests unitarios, de integración y E2E, y CI en GitHub Actions con auditoría de dependencias y Dependabot.
- Reglas de trabajo en [CLAUDE.md](../CLAUDE.md).
- [F-01](../specs/F-01.md), cuenta con Google y roles: acceso, sesiones, bienvenida, perfil, descarga y borrado, tema claro y oscuro, Privacidad y Condiciones. Cómo funcionan las sesiones: [ADR 0006](adr/0006-sesiones-y-dominio-comun.md).
- [F-18](../specs/F-18.md), panel del SuperAdmin, unida a main el 2026-12-25 (PR 2): resumen, usuarios con cambio de rol e historial, logs técnicos del servidor y del navegador, y limpieza a los 90 días ([ADR 0007](adr/0007-limpieza-de-logs.md)). Con ella, F-01 da 30 segundos de margen al renovar la sesión, para que no se cierre al cambiar de página con la renovación a medias ([ADR 0008](adr/0008-margen-al-renovar-la-sesion.md)).
- Ollama instalado en el PC del autor con los dos modelos candidatos de F-22, `gemma4:12b` y `ministral-3:14b`, que se ejecutan en la tarjeta gráfica. Guía en [ollama.md](ollama.md), con cómo poner en marcha el generador.
- [Precarga del catálogo](../specs/precarga-catalogo.md), unida a main el 2026-12-28 (PR 5): `pnpm catalog:match-composers`, `pnpm catalog:refresh` y `pnpm catalog:import`, con la lista revisada, la lista propia y la copia en [data/catalog](../data/catalog). La copia del 2026-12-28 tiene 250 compositores, 25.685 obras (1.286 destacadas, 5.957 enlazadas con Wikidata) y 236 retratos. Títulos: las reglas, después Wikidata y al final el original. El vocabulario de las reglas está revisado con el autor (2026-12-28) y ampliado con la plantilla («for…») y 14 formas: traducen 6.191 obras, Wikidata 1.326 y 18.168 se quedan con el título original, casi todas con nombre propio.
- [F-02](../specs/F-02.md), parte 1, unida a main el 2026-12-28 (PR 6): búsqueda en el catálogo, sin IA, con sugerencias en la cabecera y página de resultados, y páginas básicas de obra y compositor con código corto, redirección del slug, retratos servidos por la API y obras por género. `pnpm catalog:import` también rellena los nombres de búsqueda. Los E2E cargan un catálogo de muestra (`apps/api/test/e2e/catalog-sample.ts`).
- [Facetas del catálogo](../specs/facetas.md), unidas a main el 2026-12-30 (PR 13): plantilla y forma de cada obra sacadas del título y de Wikidata (P870), época del compositor y género; `GET /api/facets` con los recuentos; en el buscador, las palabras que son facetas se convierten en filtros que se pueden quitar, y hay un selector «Filtrar». Decisiones en el [ADR 0012](adr/0012-facetas-con-vocabulario-cerrado.md). La copia del catálogo se regeneró el 2026-12-30 con la instrumentación de Wikidata (2.584 obras la tienen): con ella, 13.715 de las 25.685 obras tienen alguna faceta (12.721 solo con el título), 11.776 con plantilla y 7.493 con forma. El resto de la copia no cambió, salvo el origen del título catalán de una obra. Los grupos de plantilla (orquesta, piano, pocos instrumentos, voces) están programados y se usarán en F-12.
- [F-03](../specs/F-03.md), parte 1 (pedir la ficha), unida a main el 2026-12-30 (PR 16): la cola de peticiones de F-22 (`generation_items` y `sheet_requests`), los avisos (`notices`, que se borran a los 90 días y con la cuenta), el botón «Pedir la ficha» con un máximo de 5 pendientes por persona (salvo el SuperAdmin), el estado «Pendiente», la franja de avisos bajo la cabecera y, en el panel, «Peticiones» para verlas y descartarlas. Sin IA ni fuentes externas. Cambios en la spec acordados con el autor: avisos en `/api/users/me/notices`, `GET /api/works/{id}/sheet-request` y las tres entregas. Quedan la parte 2 (generar y ver la ficha, con el generador de F-22) y la 3 (IMSLP, MusicBrainz, «Para ampliar», traducción y lotes).
- F-03 parte 2a (servidor del generador), unida a main el 2026-12-30 (PR 19):
  - el token del generador: crear, ver y revocar en el panel, y guardado solo como hash;
  - las reservas: orden de la cola, 10 minutos, renovar y liberar;
  - el contexto de la obra: datos básicos de Wikidata buscados una vez (`work_facts`, `movements`), los fragmentos de «La obra» y de la forma, y el nivel de la ficha (las peticiones son siempre de ficha normal);
  - la entrega: comprobaciones sin IA, publicación «sin revisar» de «La obra», «Cómo es» y, solo con análisis completo, «Forma y análisis» (`generated_contents`, `content_fragments`, `translations`), y aviso a quienes la pidieron;
  - reintentar una petición fallida, y el estado `READY` con `hasSheet`;
  - en el panel, «Peticiones» pasa a ser «Lotes» (`/es/administracion/lotes`), con el bloque «Generador».

  Decisiones en el [ADR 0013](adr/0013-generador-local-y-entregas.md).

- F-03 parte 2b-1 (programa del PC), unida a main el 2026-12-30 (PR 20): `pnpm generator:start` comprueba la configuración y que Ollama tiene los modelos, reserva hasta 10 obras, redacta «La obra» y «Cómo es», busca los datos básicos que faltan, repasa cada sección con otro modelo, vuelve a redactar una vez la que pierde más de la mitad, traduce al catalán y entrega. Renueva las reservas cada 5 minutos y las libera con Ctrl+C. Las fichas con análisis completo fallan con `FULL_ANALYSIS_NOT_SUPPORTED` hasta que se programen. Decisiones en el [ADR 0014](adr/0014-programa-del-generador.md): la API propia de Ollama con 16.384 tokens de ventana y sin razonamiento, porque con la compatible `gemma4:12b` devolvía respuestas vacías. Probado a mano el 2026-12-30 con `gemma4:12b` (redacta y traduce) y `ministral-3:14b` (repasa) sobre una obra de prueba, sin la API: 3 de 3 fichas sin fallos, en 1 minuto cada una. En esas pruebas el repaso dejó pasar una exageración («de las más populares de la historia» por «de las más interpretadas») y el catalán tenía errores («estrenis»): se miran al elegir los modelos.
- F-03 parte 2b-2 (evaluar los modelos), unida a main el 2026-12-30 (PR 21): `pnpm generator:evaluate [candidatos]` hace fichas de prueba de 10 obras de la selección con cada combinación de candidatos, sin reservar ni entregar, y las deja en `evaluations/` con un resumen. La API da el contexto con `GET /api/generator/works/{wikidataId}/context`, que no toca la cola. Por ahora, fichas normales: el análisis completo se añade a la evaluación cuando se programe (acordado con el autor el 2026-12-30). Falta lanzarla con los modelos reales y que el autor lea las fichas y elija.
- Primeras fichas reales en el PC del autor (2026-12-30): la Sinfonía n.º 41 de Mozart y la n.º 1 de Mahler. Salió un fallo, que corrige la rama `datos-no-disponibles`: la IA guardaba datos básicos con el valor «No disponible» (estreno e instrumentos de la de Mozart), con una cita real que no decía nada de ellos. Ahora ni el programa del PC ni el servidor guardan un dato que no dice nada, y las instrucciones lo prohíben (`PROMPT_VERSION` 2026-12-30.2). También se vio:
  - La sinfonía de Mahler no está enlazada con Wikidata y la búsqueda por título no encontró su artículo, así que la ficha salió solo con la biografía del compositor. Hay que decidir si estas obras se enlazan a mano antes de generarlas o si se generan de otra forma.
  - El autor quiere fichas más extensas, con más de 12 fragmentos por sección, y fuentes además de Wikipedia, para que no sea una reescritura de Wikipedia. Lo primero lo resuelve la rama `fichas-extensas`; las otras fuentes llegan con la parte 2 del RAG.
- [Fichas extensas](../specs/fichas-extensas.md), rama `fichas-extensas` (2026-12-30), sin unir todavía:
  - «La obra» tiene tres apartados con título: «Origen y composición», «Estreno y recepción» y «Legado». Cada uno tiene de 1 a 3 párrafos y como mucho 1 en Profundizar; un apartado sin nada que lo respalde no sale. «Cómo es» tiene de 1 a 3 párrafos y hasta 2 en Profundizar.
  - El contexto hace 4 búsquedas de 12 fragmentos (origen, estreno, legado y forma), en vez de 2. El programa del PC redacta y repasa cada apartado por separado, y redacta otra vez solo el que pierde más de la mitad.
  - Control de copia: una afirmación que repite 8 palabras seguidas de un fragmento que cita se quita, en el PC antes del repaso y otra vez en el servidor. No cuentan las mayúsculas, los acentos ni la puntuación, y los títulos de la obra y de sus movimientos cortan la cuenta. El resumen de la evaluación tiene la columna «Quitadas por copia».
  - Las instrucciones pasan a la versión 2026-12-30.3.
  - La migración `20261230200000_extended_sheets` borra «La obra» y «Cómo es» con el formato anterior (sus traducciones y citas, en cascada) y vuelve a poner sus obras en la cola. Los datos básicos se conservan. Se probó en la base del autor dentro de una transacción deshecha: devolvió las 2 obras a la cola y borró sus 4 secciones.

- [RAG, parte 2](../specs/rag-parte-2.md) (manual y libros), rama `rag-parte-2` (2026-12-30), sin unir todavía. Programado y probado con tests:
  - `pnpm sources:fetch` descarga los textos del índice (`data/sources/index.json`) de Project Gutenberg, LibreTexts y Wikisource, y los limpia: de Gutenberg quita la cabecera, el pie, los números de página y las notas; del manual quita las imágenes, el audio, los intérpretes, los minutos y la columna con la letra. Usa `parse5` (MIT), aprobada por el autor. Probado a mano con la página real de Mozart del manual y el libro de Gilman.
  - `pnpm sources:import` comprueba el índice (los 80 años, la licencia, las huellas y que cada obra o compositor esté en el catálogo) y carga las partes asignadas sin repetir nada.
  - Una obra con textos propios del manual o de un libro cuenta como «con artículo propio», y Wikipedia se sigue buscando si nunca se buscó o si han pasado 90 días. El artículo de Wikipedia del compositor también se busca aunque ya tenga textos del manual.
  - Índice preparado y revisado por el autor el 2026-12-30: el manual, 6 libros de Gutenberg (Gilman, Goepp, Huneker y tres de Upton) y 80 artículos del Grove de 1900 en Wikisource, con todas sus páginas corregidas y autores muertos hace más de 80 años. 647 partes: 438 asignadas a una obra o a un compositor y 209 sin asignar, que solo marcan límites. Las dudosas llevan una nota en el índice. Los 128 textos están en `data/sources/texts/`.
  - Al preparar el índice se corrigieron dos fallos: los artículos del Grove de un solo párrafo se perdían, porque Wikisource no los envuelve en `<p>`, y dos partes asignadas con el mismo título «libro — parte» chocaban en la base de datos (ahora el índice las rechaza).
  - Falta lanzar `pnpm sources:import` con el modelo de embeddings real y la base de datos del autor.
- Retratos revisados el 2026-12-28 en `data/catalog/portraits.json`: de los 99 de dominio público pendientes, se aprueban 16 cuyo autor murió en 1945 o antes (o con plantilla de Commons de más de 80 años) y se cambian 32 por otra imagen de Commons con licencia CC o de dominio público con el autor muerto hace más de 80 años. Tienen retrato 185 de los 250 compositores. Los otros 51 pendientes siguen con sus iniciales: no se encontró en Commons un retrato válido sin revisión legal.
- [Proveedores de IA](../specs/proveedores-ia.md), parte 1, unida a main el 2026-12-28 (PR 9 y 10): contrato `LlmProvider` con tipo de trabajo, imágenes, modelo y tokens; Groq y Cloudflare con `fetch`; validación con 2 reintentos; cuota por minuto y por día contada en `ai_usage`, que se borra a los 90 días; cambio de proveedor, respeto de los 429 y arranque sin claves con la IA desactivada. Reparto y estimación de tokens en el [ADR 0009](adr/0009-reparto-de-la-ia.md). Claves y `pnpm ai:check` en la [guía](guias/proveedores-ia.md). Quedan para la parte 2 la cola (`ai_jobs`) y el tope de 10 usos al día por persona, que se hacen con la primera funcionalidad que los use. Probado con las claves reales del autor el 2026-12-28 (`pnpm ai:check`): los cuatro modelos de texto de Groq y Cloudflare responden con el JSON pedido. `gpt-oss-120b` en Cloudflare tardó 27 s la primera vez (arranque en frío) y 3 s la segunda; Groq, menos de medio segundo. Los modelos `gpt-oss-20b` dieron una vez un año equivocado: no se usan para afirmar datos sin fuente. Los modelos de `VISION` no se han probado todavía: se prueban con F-02 parte 2. La cuenta de Cloudflare es la del autor, en Workers Free: no se pasa a Workers Paid sin mover antes esta app a una cuenta propia.
- [RAG](../specs/rag.md), parte 1, unida a main el 2026-12-30 (PR 12): artículos de Wikipedia en castellano, catalán, inglés y alemán de cada obra y su compositor, troceados y con embedding (`source_documents` y `source_fragments`), búsqueda de fragmentos con los topes de 12 y 8, embeddings del catálogo con `pnpm catalog:embed` y el modelo con `pnpm models:fetch`. Decisiones en el [ADR 0011](adr/0011-fuentes-del-rag.md). Probado con el modelo real y Wikipedia real el 2026-12-29: las 25.685 obras en 258 s, y las fuentes de la Quinta de Beethoven en 52 s la primera vez. Queda para la parte 2 el manual, los libros de dominio público y los datos de conciertos. `CATALOG_CONTACT` pasa a llamarse `EXTERNAL_API_CONTACT`.
- Specs aprobadas, sin implementar: [F-02](../specs/F-02.md) parte 2 (buscar fuera, con foto y añadir obras), [F-03](../specs/F-03.md) (ficha de la obra), [F-04](../specs/F-04.md) (mapa de contexto), [F-05](../specs/F-05.md) (guía de escucha), [F-06](../specs/F-06.md) (destacados), [F-07](../specs/F-07.md) (versiones e intérpretes), [F-08](../specs/F-08.md) (comparador), [F-09](../specs/F-09.md) (enlaces para escuchar), [F-10](../specs/F-10.md) (diario de escucha), [F-11](../specs/F-11.md) (sugerencias), [F-12](../specs/F-12.md) (cuestionario), [F-14](../specs/F-14.md) (glosario), [F-15](../specs/F-15.md) (estadísticas y perfil), [F-16](../specs/F-16.md) (portada), [F-17](../specs/F-17.md) (revisión de contenido), [F-19](../specs/F-19.md) (idiomas), [F-22](../specs/F-22.md) (lotes con IA local), [F-23](../specs/F-23.md) (ficha del compositor), la parte 2 del [RAG](../specs/rag.md) (manual, libros de dominio público y datos de conciertos) y la parte 2 de [proveedores de IA](../specs/proveedores-ia.md) (cola y tope de usos por persona).

## Cambio del 2026-12-29: fichas solo en local

Decidido con el autor ([ADR 0010](adr/0010-fichas-en-local.md)). Los detalles están en las specs, aprobadas el 2026-12-29:

- Los usuarios piden la ficha y queda «Pendiente». La genera el PC del SuperAdmin con la IA local (F-03, F-22 y F-23).
- La IA externa queda para lo corto y a petición, solo con cuenta y con un tope único de 10 usos al día por persona ([proveedores de IA](../specs/proveedores-ia.md)).

Lo ya programado sigue valiendo. El texto de la invitación a crear cuenta (`invitation.benefits.analyse`) ya dice «Pide la ficha» (F-03, parte 1).

De las pantallas diseñadas hay que rehacer «Obra sin ficha» y «Preparando la ficha», que pasa a ser «Pendiente», y añadir las peticiones a la de lotes. Cambian textos en «Buscar fuera», «Mis notas (visitante)», «Mapa» (el contador es de usos de IA) y «Revisión: sección».

## Cambio del 2026-12-30: ficha normal y análisis completo

Aprobado por el autor ([spec](../specs/analisis-completo.md)). El análisis movimiento a movimiento y la guía de escucha se hacen solo para una selección, que empieza con 50 obras. Las demás tienen ficha normal. Cambian F-02, F-03, F-05 y F-22. La parte 2a de F-03 ya usa las secciones `FORM_OVERVIEW` y `FORM_ANALYSIS` y rechaza «Forma y análisis» en una ficha normal. Quedan el nivel de los lotes, `works.has_full_analysis` y la etiqueta, con los lotes de F-22. El archivo `data/catalog/full-analysis.json` con la lista está por crear: hay que buscar y revisar a mano el id de Wikidata de 11 obras.

## Siguiente

Todas las specs del MVP están aprobadas. La última, la de [fechas del catálogo](../specs/fechas-catalogo.md) (2026-12-30), sin implementar: la necesita «Tal día como hoy» de F-16. El [modo concierto](../specs/F-27.md) (F-27) entra en el MVP (2026-12-30), justo después de las fichas y la guía de escucha.

1. Terminar la parte 2 del RAG (manual y libros): unir la rama y lanzar `pnpm sources:import`. Así las fichas no salen solo de Wikipedia (orden acordado con el autor el 2026-12-30). Después, lanzar `pnpm generator:evaluate` con `gemma4:12b` y `ministral-3:14b`, leer las fichas y elegir los modelos, y la 2c (página de la ficha). Después, la parte 3 de F-03 y los datos de conciertos del RAG. La parte 2 de F-02 (buscar fuera, con foto y añadir obras) espera a F-23 y F-07.

Antes de publicar la web: el autor revisa los textos de Privacidad y Condiciones, y se añaden a Privacidad el alojamiento y cuánto se guardan los registros. Privacidad tiene que nombrar a Groq y Cloudflare y decir que los datos pueden procesarse fuera de la UE, y en la cuenta de Groq está ya activado Zero Data Retention (confirmado por el autor el 2026-12-28).

Pendientes que deja F-02 parte 1:

- El `hreflang` de las fichas lo pone next-intl en la cabecera `Link` con la misma parte legible en los dos idiomas: la del otro idioma redirige a la buena. Para enlazar directamente la correcta hace falta la URL pública de la web (F-19).
- Un futuro editor de títulos en el panel tendrá que regenerar los nombres de búsqueda de la obra (`search_names`), como hace la carga del catálogo.
- En desarrollo, al cambiar de idioma React avisa de un `<script>` dentro de un componente: es el script del tema del layout y ya pasaba antes de F-02.

Para concretar al llegar a F-22 y F-17 (idea del autor, 2026-12-28). Con el cambio del 2026-12-29 ya no hay fichas de la IA externa: solo tendría sentido para sus textos cortos, como las explicaciones del mapa.

- Un lote nuevo en F-22, «repasar fichas sin revisar de la IA externa»: el PC del SuperAdmin vuelve a comparar cada afirmación de esas fichas con el fragmento que cita, con el modelo de repaso de Ollama, y el resultado se ve en la zona de revisión de F-17. Queda por decidir si una afirmación que el repaso local rechaza se quita sola o solo se marca para que decida el SuperAdmin, y cómo se distinguen en F-17 las fichas ya repasadas en local.

## Para fases posteriores al MVP

- [F-26](../specs/F-26.md), obra de la semana: spec aprobada el 2026-12-30, sin implementar. Sustituirá a la obra del día de F-16. La pone el SuperAdmin a mano desde su panel, o la elige la IA de forma automática. Cómo elige la IA se concreta al implementarla.
- [F-24](../specs/F-24.md), viaje en el tiempo y tal día como hoy, en una sola sección (la F-25 se unió a ella): spec aprobada el 2026-12-30, sin implementar. **Quizá se haga dentro del MVP** (nota del autor); se decide más adelante.
- F-13, previa de concierto: preparar un concierto a partir del texto o la foto de su programa. Sacada del MVP el 2026-12-24. No tiene spec. Quedó sin decidir cómo se piden las fichas de las obras del programa que no la tienen.
- F-20, pregunta a la obra: chat que responde solo con la ficha y sus fuentes. Descartada para el MVP porque gastaría la cuota gratuita de IA en cada pregunta. No tiene spec.
- F-21, rutas de escucha: itinerarios de 5 a 8 obras. No tiene spec.
- Ampliar las estadísticas y el perfil de oyente (F-15): qué otras cifras y tendencias se pueden ofrecer. Por concretar con el autor.
- **A estudiar, sin decidir** (idea del autor, 2026-12-29): «Qué está sonando», un botón que graba unos segundos con el micrófono y dice qué obra suena, para abrir su ficha o pedirla. Los servicios como AudD (300 consultas gratis y después desde 5 $ al mes por 1.000) reconocen una grabación comercial concreta, no la obra tocada en directo. AcoustID no sirve, porque necesita el archivo entero. Primer paso: probar unas 30 grabaciones de clásica con las consultas gratis de AudD. Habría que explicar el uso del micrófono en Privacidad.

- **A estudiar, sin decidir** (2026-12-30): **programa de mano con QR**. Una orquesta, una banda o un conservatorio crea la página de su concierto con las fichas de las obras, y el público la abre con un QR desde la butaca. Podría ser un servicio de pago. No tiene spec.
- **A estudiar, sin decidir** (2026-12-30): **audioguía**. La app cuenta la obra en unos 3 minutos. Se podría empezar con la voz del navegador, aunque la calidad cambia según el móvil, sobre todo en catalán. No tiene spec.

## Por decidir

- Nombre de la app, fuentes y licencia.

## Antes de publicar la web

- Añadir a Privacidad el proveedor de alojamiento. Describir también los logs técnicos de F-18: errores del servidor y del navegador y cambios de rol, que se guardan 90 días.
- Cambiar `EXTERNAL_API_CONTACT` (Wikipedia, Wikidata, Commons y MusicBrainz) de la URL del repositorio al correo de contacto de la app, que deja de servir si el repositorio pasa a ser privado.
- Rellenar `LEGAL_OWNER_NAME` y `LEGAL_CONTACT_EMAIL`, y ajustar `TRUST_PROXY` a los proxies del alojamiento. Con un valor mal puesto, el límite de búsquedas por IP de F-02 contaría a todos como uno solo o se podría saltar.
- La API sirve los retratos desde `data/catalog/copy` en la raíz del repositorio: el despliegue tiene que incluir esa carpeta.
- El despliegue tiene que lanzar `pnpm models:fetch` y conservar `models/`, y la máquina necesita unos 700 MB de memoria más para el modelo de embeddings ([ADR 0011](adr/0011-fuentes-del-rag.md)).
- La invitación a crear una cuenta anuncia ventajas que aún no existen (F-02, F-10, F-11, F-15): comprobar que ya están.
