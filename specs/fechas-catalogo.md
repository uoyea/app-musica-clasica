# Fechas del catálogo

**Estado:** Borrador, pendiente de aprobar · **Fecha:** 2026-12-30

## Objetivo

Que la app sepa, con día, mes y año cuando se conocen, cuándo nació y murió cada compositor y cuándo se compuso, se estrenó y se publicó cada obra.

Es un trabajo interno, sin pantallas ni número propio. Lo usan «Tal día como hoy» de la portada ([F-16](F-16.md)), el viaje en el tiempo ([F-24](F-24.md)), la página de efemérides ([F-25](F-25.md)) y la obra de la semana ([F-26](F-26.md)).

Hace falta porque hoy el catálogo solo guarda el **año** de nacimiento y de muerte de los compositores, y ninguna fecha de las obras. F-16 pide fechas exactas y no dice dónde se guardan.

Amplía la [precarga del catálogo](precarga-catalogo.md).

## Flujo

1. `pnpm catalog:refresh` pide también las fechas a Wikidata y las guarda en la copia del repositorio.
2. `pnpm catalog:import` las guarda en PostgreSQL, sin conectarse a internet.
3. Cuando se publica la ficha de una obra ([F-03](F-03.md)), sus fechas verificadas completan las que falten.

## Reglas de negocio

### De dónde sale cada fecha

| Fecha               | Wikidata   | Si Wikidata no la tiene                   |
| ------------------- | ---------- | ----------------------------------------- |
| Nacimiento y muerte | P569, P570 | El año de Open Opus                       |
| Composición         | P571       | El año de los datos básicos de la ficha   |
| Estreno             | P1191      | La fecha de los datos básicos de la ficha |
| Publicación         | P577       | No se guarda                              |

- De la ficha valen los datos verificados. Los leídos por la IA (`WIKIPEDIA_AI`) solo cuentan cuando un Admin los ha confirmado.
- Las fechas de obras solo pueden venir de Wikidata si la obra está enlazada: 5.957 de 25.685, y 701 de las 1.286 destacadas (copia del 2026-12-30). Entre las que no lo están hay obras muy conocidas, como «Carmen» o el «Boléro». Las de la selección de [análisis completo](analisis-completo.md) se enlazan a mano.

### Precisión

- Se guarda solo lo que se sabe: día, mes o año. Una fecha con el año nada más nunca se convierte en 1 de enero.
- Las que solo dan la década o el siglo, y las marcadas como aproximadas, supuestas o dudosas, no se guardan. Tampoco las futuras.
- **1 de enero en una obra:** se guarda solo el año. Wikidata tiene 39 estrenos con ese día, muchos más que cualquier otro, y todo indica que en la mayoría solo se sabía el año. Se pierde algún estreno real de Año Nuevo, pero no se inventa ninguno.
- Si Wikidata da varias, se usan las de rango preferente. Si aún quedan varias, se guarda solo la parte en la que coinciden: mismo año y distinto día, el año; distinto año, nada.

### Calendario

- Hasta que cada país adoptó el calendario gregoriano, las fechas se escribían con el juliano, que va varios días por detrás. Wikidata indica en cuál está cada una.
- **Hasta 1752 se guarda y se muestra el día en su calendario original.** Bach nació el 21 de marzo de 1685 del calendario juliano, y ese es el día que se celebra.
- **Desde 1753, siempre en el gregoriano.** Ya solo seguían con el juliano países como Rusia, y sus fechas se suelen dar convertidas: Chaikovski nació el 7 de mayo de 1840, no el 25 de abril.
- El servicio de consultas de Wikidata devuelve las fechas [convertidas al gregoriano](https://www.wikidata.org/wiki/Help:Dates). Las julianas hasta 1752 se convierten de vuelta. Sin ese paso, Bach saldría el 31 de marzo.

### Coherencia

- Se descarta la fecha imposible: una muerte anterior al nacimiento, una composición fuera de la vida del compositor o un estreno anterior a su nacimiento. Un estreno o una publicación póstumos sí valen.
- El año de nacimiento y de muerte del compositor pasa a ser el de Wikidata cuando lo tiene. Así se corrige a quien consta como vivo porque Open Opus no tiene su muerte. Hoy son 4: Harrison Birtwistle, Sofia Gubaidulina, Wolfgang Rihm y Ned Rorem.
- Hay 7 compositores cuyos años no coinciden en las dos fuentes: Byrd, Charpentier, Dufay, Gesualdo, Alessandro Marcello, Ockeghem y Praetorius. Se revisan con el autor antes de la primera carga.
- Cada descarte sale en el resumen del comando, con su motivo.

## Datos

| Tabla           | Campos                                                                                                                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog_dates` | id, composer_id o work_id, kind (`BIRTH`, `DEATH`, `COMPOSED`, `PREMIERED`, `PUBLISHED`), year, month, day, calendar (`GREGORIAN`, `JULIAN`), source (`WIKIDATA`, `OPEN_OPUS`, `SHEET`), source_url |

- Una fecha es de un compositor o de una obra, nunca de los dos, y hay una por tipo.
- `month` y `day` pueden estar vacíos. No hay día sin mes.
- Lleva un índice por mes y día, y otro por año.
- La carga rehace las de Wikidata y Open Opus, y no toca las `SHEET` salvo que Wikidata ya tenga esa fecha.

### Cobertura

Medida el 2026-12-30 sobre la copia del catálogo y Wikidata, con estas reglas:

| Dato                    | Con el año | Con el día exacto |
| ----------------------- | ---------- | ----------------- |
| Nacimiento (250)        | 239        | 220               |
| Muerte (250)            | 240        | 228               |
| Composición de una obra | 1.551      | 129               |
| Estreno de una obra     | 1.348      | 1.205             |
| Publicación de una obra | 1.616      | 45                |

- 3.004 obras tienen alguna fecha, y 558 de ellas son destacadas.
- **Para el viaje en el tiempo:** hay 291 años con 3 obras o más, entre ellos todos los del siglo XIX y casi todos los del XX. Antes de 1700 casi no hay obras con fecha. 1824 tiene 19.
- **Para las efemérides:** 354 de los 366 días tienen alguna, y 275 tienen 3 o más.
- Las fichas añadirán más fechas de obras según se publiquen.

## Criterios de aceptación

- **Dado** un compositor con fecha exacta en Wikidata, **cuando** se carga el catálogo, **entonces** se guardan su día, mes y año.
- **Dada** una obra con solo el año del estreno, **cuando** se carga, **entonces** el mes y el día quedan vacíos.
- **Dada** una fecha con precisión de siglo o marcada como aproximada, **cuando** se crea la copia, **entonces** no se guarda.
- **Dado** Bach, con el 21 de marzo de 1685 en calendario juliano, **cuando** se carga, **entonces** se guarda el 21 de marzo, no el 31.
- **Dado** Chaikovski, nacido el 25 de abril de 1840 del calendario juliano, **cuando** se carga, **entonces** se guarda el 7 de mayo.
- **Dado** un estreno del 1 de enero de 1865, **cuando** se carga, **entonces** se guarda solo 1865.
- **Dadas** dos fechas de estreno del mismo año y del mismo rango, **cuando** se crea la copia, **entonces** se guarda solo el año.
- **Dada** una obra «compuesta» antes de nacer su compositor, **cuando** se crea la copia, **entonces** la fecha se descarta y sale en el resumen.
- **Dado** un compositor sin año de muerte en Open Opus y con él en Wikidata, **cuando** se carga, **entonces** se guarda el de Wikidata.
- **Dada** una ficha con un año leído por la IA y sin confirmar, **cuando** se publica, **entonces** no entra en `catalog_dates`; al confirmarlo un Admin, sí.
- **Dada** una carga repetida con la misma copia, **cuando** termina, **entonces** no cambia nada.

Los tests usan copias pequeñas de ejemplo y nunca llaman a Wikidata.

## Fuera de esta spec

- El lugar del estreno.
- Las fechas de los intérpretes y de las grabaciones.
- Corregir fechas a mano desde la app. Un error se corrige en Wikidata o en los datos de la ficha (F-17).

## Dependencias nuevas

Ninguna.

## Dudas abiertas

Ninguna.
