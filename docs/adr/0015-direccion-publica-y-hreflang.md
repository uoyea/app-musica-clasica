# 0015. Dirección pública de la web y hreflang

- **Estado:** Aceptado
- **Fecha:** 2026-12-30

## Contexto

La página de la ficha ([spec](../../specs/ficha-pagina.md)) se indexa en castellano cuando está hecha, y en catalán solo si tiene traducción. La versión indexable lleva su dirección canónica y enlaza con `hreflang` la del otro idioma, solo si esa también es indexable. Para eso hacen falta direcciones completas (`https://dominio/es/obra/...`), y la web no conocía su propio dominio.

Además, next-intl añadía en la cabecera `Link` de todas las páginas los `hreflang` de los dos idiomas (opción `alternateLinks`), también en las que no se indexan, y con el dominio sacado de la propia petición.

## Decisión

- **`SITE_URL`** (acordado con el autor el 2026-12-30): la dirección pública de la web, solo el origen. Se valida al arrancar. En producción es obligatoria y con https, salvo `localhost` para las pruebas E2E. En desarrollo, sin ella, se usa `http://localhost:3000`. Next la usa como `metadataBase`.
- **No se usa la cabecera Host** para construir direcciones: la puede falsear quien hace la petición.
- **Sin la cabecera `Link` de next-intl** (`alternateLinks: false`, acordado con el autor el 2026-12-30). Cada página pública pone su canónica y sus `hreflang` en sus metadatos: la ficha según la spec, y la portada, Privacidad y Condiciones en sus dos idiomas, con el castellano por defecto (`x-default`).

## Consecuencias

- Una página pública nueva tiene que poner sus `hreflang` ella misma (`publicAlternates` en `apps/web/src/lib/page-metadata.ts`, o los suyos si dependen del contenido).
- La portada y los textos legales se generan al compilar, con su canónica dentro: `SITE_URL` hace falta también en `pnpm build` de producción. La CI usa la dirección local, porque solo compila.
- Antes de publicar la web hay que poner `SITE_URL` en el servidor y al compilar.
