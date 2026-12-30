# F-03 parte 2c: página de la ficha

**Estado:** Aprobada · **Fecha:** 2026-12-30

## Objetivo

Que la ficha que entrega el generador (F-03 partes 2a y 2b) se pueda leer en la web: sus secciones, de dónde sale cada afirmación, qué está verificado y qué lo ha redactado la IA. Concreta, para esta entrega, la parte de [F-03](F-03.md) que toca a la página: «Secciones, por orden», «Marcas y fuentes», «Profundizar», «Dirección y buscadores» y «Páginas». Lo que F-03 deja para la parte 3 (traducir con la IA externa, «Para ampliar», IMSLP y MusicBrainz) sigue fuera.

## Flujo

1. Cualquiera, con cuenta o sin ella, abre `/es/obra/…` o `/ca/obra/…`.
2. **Sin ficha o pendiente:** ve los datos básicos que haya y, como ahora, el botón «Pedir la ficha» o el estado «Pendiente». La página pide no indexarse.
3. **Con ficha:** ve las secciones en el orden de F-03. Al tocar una afirmación o un dato se abre un panel con su fuente. Al final está la lista de todas las fuentes con sus licencias.
4. Un oyente `EXPERT` ve los bloques «Profundizar» abiertos; los demás, cerrados.

## Reglas de negocio

### Qué se muestra en esta entrega

Las secciones de F-03 que ya tienen contenido, por orden:

| Sección          | Qué se ve                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| Datos básicos    | Año, estreno (fecha y lugar), tonalidad, instrumentos, duración (siempre aproximada) y movimientos |
| La obra          | «Origen y composición», «Estreno y recepción» y «Legado», cada uno con su título                   |
| Compositor       | Nombre, años, retrato con su crédito y enlace a su página, hasta que exista su ficha (F-23)        |
| Cómo es          | De 1 a 3 párrafos                                                                                  |
| Forma y análisis | Solo con análisis completo. Todavía no se generan: no aparece                                      |
| Fuentes          | Todas las que usa la ficha, con su enlace y su licencia                                            |

- Destacados (F-06), guía (F-05), mapa (F-04), versiones (F-07), «Para ampliar» (parte 3) y el botón «La he escuchado» (F-10) llegan con sus specs. Mientras, no aparecen, y la app no lo presenta como un fallo.
- Como solo hay contenido para la pestaña «Obra», en esta entrega no hay pestañas: la ficha es una sola página. Llegarán cuando la guía, el mapa o las versiones tengan contenido (F-03, «Páginas»).
- Una sección o un apartado sin nada no aparece (RN-02). Un dato que no está no se muestra.
- Una obra «sin artículo propio» (`NO_ARTICLE`) lleva el aviso de que hay poca información.
- Los datos básicos se ven también en una obra sin ficha: son los verificados que ya estén guardados.

### Marcas

- Lo verificado lleva borde sólido y el texto «Verificado», con su fuente (Wikidata). Lo redactado con IA lleva borde discontinuo y el texto «Redactado con IA a partir de las fuentes». Un dato leído por la IA en Wikipedia lleva borde discontinuo y «Leído por la IA en Wikipedia» hasta que un Admin lo confirme (F-17). La diferencia nunca va solo en el borde.
- El estado de revisión sigue oculto (F-03 y F-17).

### Fuentes

- Al tocar una afirmación o un dato se abre un panel con su fuente o sus fuentes: título del documento, sección, tipo (Wikipedia, manual o libro), licencia y enlace, que abre fuera de la app. En un libro se ve también el autor y el año, para que se entienda que es una opinión de su época (RAG parte 2). Decidido con el autor el 2026-12-30: el texto se lee limpio, sin números de nota.
- En el móvil el panel sale desde abajo; en escritorio, junto a la afirmación. Se cierra con su botón, con Escape o tocando fuera, y el foco vuelve a la afirmación. Se puede abrir con el teclado.
- Al final, «Fuentes» lista cada documento una vez, con su enlace y su licencia, y la nota de F-03: los textos de Wikipedia y del manual _Understanding Music_ son CC BY-SA 4.0, y los libros son de dominio público.
- La API no devuelve el texto de los fragmentos: solo lo necesario para citar su documento.

### Profundizar

- Cada bloque «Profundizar» va plegado. Para un oyente con nivel `EXPERT`, desplegado. Se puede abrir y cerrar siempre, sin JavaScript.

### Idioma

- La ficha se ve en el idioma de la página si tiene traducción en ese idioma y no está desfasada (`is_stale`).
- Si no la tiene, cualquiera la ve en castellano con el aviso de que aún no está traducida. En esta entrega no se traduce nada: la traducción con la IA externa es de la parte 3 (decidido con el autor el 2026-12-30).

### Buscadores

- Una ficha hecha se indexa en castellano. En catalán, solo si tiene traducción. Una página sin ficha, pendiente o sin traducir pide no indexarse (decidido con el autor el 2026-12-30).
- La página indexable lleva su dirección canónica y enlaza con `hreflang` su versión en el otro idioma, solo si esa versión también es indexable. La de por defecto es la castellana (F-19).
- Las direcciones completas salen de `SITE_URL`, y la cabecera `Link` de next-intl, que ponía `hreflang` en todas las páginas, se quita (decidido con el autor el 2026-12-30, [ADR 0015](../docs/adr/0015-direccion-publica-y-hreflang.md)).
- El título y la descripción para buscadores salen del título de la obra, el compositor y la primera afirmación de «La obra». `sitemap.xml` es de F-16.

## API

| Endpoint              | Quién   | Qué cambia                                                                     |
| --------------------- | ------- | ------------------------------------------------------------------------------ |
| `GET /api/works/{id}` | Público | Añade los datos básicos y, si la ficha está hecha, sus secciones y sus fuentes |

Es público porque la app se puede leer sin cuenta (F-03): solo enseña lo que ya existe y nunca llama a la IA ni a fuentes externas. Sin sesión no sabe el nivel del oyente: la web pide el nivel por su cuenta, con la sesión.

La respuesta añade:

- `facts`: cada dato con su tipo, su valor, si está verificado y su fuente (Wikidata con su enlace, o el fragmento citado por la IA). Los movimientos, con su número, título y tonalidad.
- `sheet`, nulo salvo con la ficha hecha:
  - `locale`: el idioma en que viene el contenido, que puede no ser el pedido.
  - `about` y `overview` con sus afirmaciones; cada afirmación cita sus fuentes con el id del documento y la sección, no con los ids de los fragmentos.
  - `lowInformation`: si la obra no tiene artículo propio.
- `sources`: cada documento citado, una vez, con su id, título, tipo, licencia, autor, año, idioma y enlace. Va fuera de `sheet` porque también lo citan los datos leídos por la IA.
- Las secciones ocultas o fallidas no salen (F-03).
- Ningún código de error nuevo.

## Criterios de aceptación

### Ver

- **Dada** una obra con ficha, **cuando** la abre un visitante, **entonces** ve los datos básicos, «La obra», el compositor, «Cómo es» y las fuentes, y no se llama a la IA ni a fuentes externas.
- **Dada** una obra sin ficha con datos de Wikidata, **cuando** se abre, **entonces** se ven esos datos como verificados, con el botón para pedirla o el estado «Pendiente».
- **Dada** una ficha sin «Legado», **cuando** se abre, **entonces** «La obra» tiene los otros dos apartados y no hay hueco ni aviso de fallo.
- **Dada** una ficha normal, **cuando** se abre, **entonces** no aparecen «Forma y análisis», guía ni pestañas, y no se presenta como un fallo.
- **Dada** una obra sin artículo propio, **cuando** se abre su ficha, **entonces** lleva el aviso de poca información.
- **Dada** una sección oculta o fallida, **cuando** se pide la obra a la API, **entonces** no está en la respuesta.

### Marcas y fuentes

- **Dado** un dato de Wikidata, **cuando** se muestra, **entonces** lleva borde sólido, el texto «Verificado» y el enlace a Wikidata.
- **Dado** un dato leído por la IA y sin confirmar, **cuando** se muestra, **entonces** lleva borde discontinuo y el texto que lo dice.
- **Dada** una afirmación, **cuando** se toca o se activa con el teclado, **entonces** se abre el panel con el título, la sección, la licencia y el enlace de cada fuente que cita; con Escape se cierra y el foco vuelve a la afirmación.
- **Dada** una afirmación que cita un libro, **cuando** se abre su fuente, **entonces** se ven el autor, el año y «dominio público».
- **Dada** una ficha con varias afirmaciones del mismo documento, **cuando** se mira «Fuentes», **entonces** ese documento sale una sola vez.
- **Dada** una ficha, **cuando** se pide a la API, **entonces** la respuesta no trae el texto de los fragmentos.

### Profundizar

- **Dado** un oyente `EXPERT`, **cuando** abre una ficha, **entonces** los bloques Profundizar están desplegados; para un visitante o un oyente de otro nivel, plegados.

### Idioma y buscadores

- **Dada** una ficha con traducción, **cuando** se abre en catalán, **entonces** se ve en catalán y se puede indexar, con `hreflang` a las dos versiones.
- **Dada** una ficha sin traducción o con la traducción desfasada, **cuando** se abre en catalán, **entonces** se ve en castellano con el aviso, la página pide no indexarse y no se llama a la IA.
- **Dada** una ficha sin traducción, **cuando** se abre en castellano, **entonces** se indexa y no enlaza la versión catalana con `hreflang`.
- **Dada** una obra sin ficha o pendiente, **cuando** la visita un buscador, **entonces** la página pide no indexarse.

### Móvil y escritorio

- **Dada** una ficha, **cuando** se abre en Android, iPhone y escritorio, **entonces** se lee entera, el panel de la fuente se abre y se cierra, y no hay desbordamientos.

## Fuera de esta spec

- Traducir con la IA externa, «Para ampliar», IMSLP y MusicBrainz: F-03 parte 3.
- Destacados (F-06), guía (F-05), mapa (F-04), versiones (F-07), «La he escuchado» (F-10) y las pestañas que llegarán con ellas.
- La ficha del compositor (F-23), confirmar datos y mostrar el estado de revisión (F-17), y `sitemap.xml` (F-16).

## Dependencias nuevas

Ninguna.

## Dudas abiertas

Ninguna.
