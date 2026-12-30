# 0011. Facetas con vocabulario cerrado

- **Estado:** Aceptado
- **Fecha:** 2026-12-30

## Contexto

La [spec de facetas](../../specs/facetas.md) pide clasificar las obras por plantilla, forma, época y género, y reconocer esas palabras en el buscador sin IA. Las obras vienen de Open Opus, con títulos en inglés, y de Wikidata, con la instrumentación (P870).

## Decisión

- **Listas cerradas** en `packages/schemas` (`SCORINGS`, `FORMS`): la base de datos solo guarda códigos de esas listas, con una restricción que exige mayúsculas. Un valor de Wikidata que no está en la tabla de `wikidata-scoring.ts` se ignora; un instrumento poco frecuente (clave, marimba, sintetizador) se queda sin faceta en vez de crear un código suelto.
- **La banda de metales no es la banda de música** (`WIND_BAND`): se deja fuera para no mezclar repertorios.
- **Si título y Wikidata dan el mismo valor**, se guarda una vez con origen `RULES`.
- **Diccionario del buscador** (`facet-words.ts`) en castellano, catalán e inglés, sin acentos y con plurales generados (también el catalán en -es: simfonia, simfonies). «Clásica» y «clásico» no son época: casi siempre quieren decir «música clásica», y se tratan como palabras genéricas («obra», «pieza», «música»…), que se quitan cuando la búsqueda tiene alguna faceta.
- **«Ningún resultado por un filtro»** (`blockedBy`): se prueban los filtros en orden, primero los reconocidos en el texto y luego los elegidos en el selector, y se nombra el primero que, quitado, da obras.

## Consecuencias

- Añadir un instrumento o una forma es cambiar la lista y sus traducciones (`Scorings` y `Forms` en `messages`), no los datos.
- Las facetas de Wikidata necesitan la copia del catálogo con `instrumentation`: hasta regenerarla con `pnpm catalog:refresh`, solo se aplican las del título.
