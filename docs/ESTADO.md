# Estado del proyecto

Nota de traspaso entre sesiones. Se actualiza al cerrar cada bloque de trabajo.

**Última actualización:** 2026-12-24

## Hecho

- Esqueleto del monorepo: web (Next.js, PWA, castellano y catalán), API (NestJS, Prisma, PostgreSQL con pgvector), generador local y paquetes `schemas` y `ai`.
- Tests unitarios, de integración y E2E, y CI en GitHub Actions con auditoría de dependencias y Dependabot.
- Reglas de trabajo en [CLAUDE.md](../CLAUDE.md).
- Specs aprobadas, sin implementar: [F-01](../specs/F-01.md) (cuenta con Google y roles), [F-02](../specs/F-02.md) (búsqueda), [F-03](../specs/F-03.md) (ficha de la obra), [F-04](../specs/F-04.md) (mapa de contexto), [F-05](../specs/F-05.md) (guía de escucha), [F-06](../specs/F-06.md) (destacados), [F-07](../specs/F-07.md) (versiones e intérpretes), [F-08](../specs/F-08.md) (comparador), [F-09](../specs/F-09.md) (enlaces para escuchar), [F-10](../specs/F-10.md) (diario de escucha), [F-11](../specs/F-11.md) (sugerencias), [F-12](../specs/F-12.md) (cuestionario), [F-14](../specs/F-14.md) (glosario), [F-15](../specs/F-15.md) (estadísticas y perfil), [F-16](../specs/F-16.md) (portada), [F-17](../specs/F-17.md) (revisión de contenido), [F-18](../specs/F-18.md) (panel del SuperAdmin), [F-19](../specs/F-19.md) (idiomas), [F-22](../specs/F-22.md) (lotes con IA local), [F-23](../specs/F-23.md) (ficha del compositor), [precarga del catálogo](../specs/precarga-catalogo.md), [RAG](../specs/rag.md) y [proveedores de IA](../specs/proveedores-ia.md).

Todavía no hay ninguna funcionalidad.

## Siguiente

Todas las specs del MVP están aprobadas. No se empieza a programar hasta que el autor lo diga.

1. Implementar F-01, con los textos de Privacidad y Condiciones, y después F-18.
2. Instalar Ollama y escribir su guía.

## Para fases posteriores al MVP

- F-13, previa de concierto: preparar un concierto a partir del texto o la foto de su programa. Sacada del MVP el 2026-12-24. No tiene spec. Quedó sin decidir si las obras del programa sin ficha cuentan en el límite de 2 al día.
- F-20, pregunta a la obra: chat que responde solo con la ficha y sus fuentes. Descartada para el MVP porque gastaría la cuota gratuita de IA en cada pregunta. No tiene spec.
- F-21, rutas de escucha: itinerarios de 5 a 8 obras. No tiene spec.
- Ampliar las estadísticas y el perfil de oyente (F-15): qué otras cifras y tendencias se pueden ofrecer. Por concretar con el autor.

## Por decidir

- Nombre de la app, fuentes y licencia.
