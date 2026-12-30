# Análisis completo de una selección de obras

**Estado:** Borrador, pendiente de aprobar · **Fecha:** 2026-12-30

## Objetivo

Que el análisis detallado se haga bien en unas pocas obras muy conocidas, en lugar de a medias en todas. Todas las demás tienen su ficha, pero sin él. Se empieza con **50 obras** y se van añadiendo más.

No tiene número propio: cambia la ficha ([F-03](F-03.md)), la guía de escucha ([F-05](F-05.md)) y los lotes ([F-22](F-22.md)), y lo usan la obra de la semana ([F-26](F-26.md)) y el modo concierto ([F-27](F-27.md)).

## Flujo

1. El SuperAdmin tiene la lista inicial en un archivo del repositorio, ya revisada.
2. Crea en F-22 un lote de nivel «análisis completo» con esa lista y lo genera en su PC.
3. Lee cada una y la corrige o la aprueba en F-17.
4. Para añadir más, crea otro lote del mismo nivel con las obras que quiera.

## Reglas de negocio

### Qué lleva cada ficha

| Sección                                                  | Ficha normal | Análisis completo |
| -------------------------------------------------------- | ------------ | ----------------- |
| Datos básicos, con sus movimientos                       | Sí           | Sí                |
| Destacados: resumen, idea para quedarse y datos curiosos | Sí           | Sí                |
| La obra: historia, estreno y recepción                   | Sí           | Sí                |
| Compositor                                               | Sí           | Sí                |
| Cómo es: un párrafo sobre su forma                       | Sí           | Sí                |
| **Forma y análisis**, movimiento a movimiento            | No           | **Sí**            |
| **Guía de escucha**, con los momentos en los que fijarse | No           | **Sí**            |
| Mapa de contexto                                         | Sí           | Sí                |
| Para ampliar y fuentes                                   | Sí           | Sí                |

- Lo que se deja para la selección es lo que más depende de las fuentes y lo que más cuesta revisar.
- Las reglas de fuentes y comprobaciones son las mismas en las dos (RN-02).
- «Forma y análisis» y la guía son secciones aparte. Por eso pasar una obra de normal a completa solo **añade**, y no toca lo ya revisado.

### Cuándo se dice que una obra lo tiene

- Cuando están publicadas las dos secciones y la guía tiene al menos un momento. Si las fuentes no dan para eso, la obra se queda como ficha normal y el lote la marca, para que el SuperAdmin la cambie por otra.
- Lleva la etiqueta «Análisis completo» en su ficha y en la búsqueda.
- **Una ficha normal no se presenta como incompleta:** no hay huecos, avisos ni secciones vacías.

### Quién lo decide

- Solo el SuperAdmin. Los usuarios piden fichas normales y no pueden pedir un análisis completo.

### Lista inicial

Está en `data/catalog/full-analysis.json`, con el id de Open Opus y el de Wikidata de cada obra.

- Las señaladas con \* están en el catálogo sin enlazar con Wikidata, así que no tendrían fechas ni artículo seguro. Su id se busca y **se revisa a mano**, como los compositores de la [precarga](precarga-catalogo.md), y `catalog:refresh` lo respeta. Son 11.
- Todas menos dos están entre las destacadas de Open Opus. Las dos son las Variaciones Goldberg y El lago de los cisnes.

Propuesta, a revisar por el autor:

1. Monteverdi, La fábula de Orfeo
2. Purcell, Dido y Eneas \*
3. Vivaldi, Las cuatro estaciones
4. Bach, Concierto de Brandeburgo n.º 5
5. Bach, Pasión según san Mateo \*
6. Bach, Variaciones Goldberg
7. Bach, Tocata y fuga en re menor, BWV 565
8. Händel, El Mesías
9. Haydn, Sinfonía n.º 94, «La sorpresa»
10. Mozart, Sinfonía n.º 40
11. Mozart, Réquiem
12. Mozart, La flauta mágica
13. Mozart, Concierto para clarinete
14. Beethoven, Sinfonía n.º 3, «Heroica»
15. Beethoven, Sinfonía n.º 5
16. Beethoven, Sinfonía n.º 9, «Coral»
17. Beethoven, Sonata para piano n.º 14, «Claro de luna»
18. Schubert, Sinfonía n.º 8, «Inacabada»
19. Schubert, Viaje de invierno
20. Mendelssohn, Concierto para violín en mi menor
21. Chopin, Nocturnos, op. 9
22. Chopin, Balada n.º 1
23. Schumann, Concierto para piano
24. Berlioz, Sinfonía fantástica
25. Liszt, Sonata para piano en si menor
26. Rossini, El barbero de Sevilla \*
27. Verdi, La traviata \*
28. Wagner, Tristán e Isolda
29. Bizet, Carmen \*
30. Brahms, Sinfonía n.º 4
31. Brahms, Un réquiem alemán
32. Chaikovski, Sinfonía n.º 6, «Patética»
33. Chaikovski, El lago de los cisnes
34. Chaikovski, Concierto para piano n.º 1
35. Dvořák, Sinfonía n.º 9, «Del Nuevo Mundo»
36. Smetana, Mi patria \*
37. Músorgski, Cuadros de una exposición \*
38. Grieg, Concierto para piano
39. Mahler, Sinfonía n.º 5 \*
40. R. Strauss, Así habló Zaratustra
41. Puccini, La bohème
42. Debussy, La mer
43. Debussy, Preludio a la siesta de un fauno
44. Ravel, Boléro \*
45. Stravinsky, La consagración de la primavera
46. Holst, Los planetas
47. Rajmáninov, Concierto para piano n.º 2
48. Falla, El amor brujo
49. Rodrigo, Concierto de Aranjuez \*
50. Albéniz, Iberia \*

Reservas, por si alguna no sale bien: _Rhapsody in Blue_ (Gershwin), Sinfonía n.º 5 (Shostakóvich), Concierto para violonchelo (Elgar), _Carmina Burana_ (Orff), Concierto para violín (Sibelius), Réquiem (Fauré) y Sinfonía n.º 3 (Saint-Saëns).

La elección es por fama y para que haya épocas y géneros distintos, con 4 obras como máximo por compositor y tres españolas. Las suites para violonchelo de Bach no están porque el catálogo las tiene por separado y la n.º 1 no tiene artículo propio en Wikipedia en ninguno de los cuatro idiomas.

## Datos

| Tabla     | Campos                                                                         |
| --------- | ------------------------------------------------------------------------------ |
| `works`   | se añade: has_full_analysis, que se recalcula al publicar, ocultar o restaurar |
| `batches` | se añade: depth, en F-22                                                       |

En `generated_contents`, «Cómo es» usa la sección `FORM_OVERVIEW` y «Forma y análisis», `FORM_ANALYSIS`.

## Criterios de aceptación

- **Dada** una obra de la selección ya generada, **cuando** se abre, **entonces** tiene «Forma y análisis», guía de escucha y la etiqueta «Análisis completo».
- **Dada** cualquier otra obra con ficha, **cuando** se abre, **entonces** no tiene esas secciones, ni huecos, ni avisos de que falten.
- **Dada** una obra con ficha normal aprobada, **cuando** pasa a análisis completo, **entonces** lo aprobado no cambia y las dos secciones nuevas quedan «sin revisar».
- **Dada** una obra de la que no sale ningún momento con respaldo, **cuando** termina el lote, **entonces** no lleva la etiqueta y el panel lo dice.
- **Dada** una obra con análisis completo, **cuando** un Admin oculta su guía, **entonces** pierde la etiqueta; al restaurarla, la recupera.
- **Dada** una obra de la lista sin enlazar en Open Opus, **cuando** se crea la copia del catálogo, **entonces** queda enlazada con el id revisado.
- **Dado** un Admin, **cuando** intenta crear un lote de análisis completo, **entonces** recibe `FORBIDDEN`.

## Cambios en otras specs

Ya escritos en F-02, F-03, F-05 y F-22, a falta de aprobarlos.

## Fuera de esta spec

- Que los usuarios voten o propongan obras para analizar.

## Dependencias nuevas

Ninguna.

## Dudas abiertas

- La lista de las 50 obras.
