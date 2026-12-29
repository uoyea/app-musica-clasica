# 0010: Fichas completas solo con la IA local

**Estado:** Aceptado · **Fecha:** 2026-12-29

## Contexto

Las specs dejaban que cualquier usuario con cuenta generase 2 fichas al día con Groq y Cloudflare. Con sus cuotas gratuitas se estimaban unas 15 fichas al día para toda la app, y F-22 ya preveía otro camino, los lotes en el PC del SuperAdmin.

## Decisión

- **En el PC del SuperAdmin, con Ollama (F-22):** las fichas completas de obras y compositores, con su mapa y su traducción al catalán.
- **Con la IA externa:** lo corto y a petición, como las recomendaciones o la explicación de una relación del mapa.
- El usuario pide la ficha. Queda «Pendiente» en una cola, y recibe un aviso cuando se publica.
- Hay un tope único de 10 usos de IA externa al día por persona, solo con cuenta, en lugar de un límite por funcionalidad.

## Consecuencias

- Un solo camino para generar fichas: menos código y menos pruebas. No hace falta mostrar el avance en directo.
- Las fichas no gastan cuota externa ni tienen el límite de 8.000 tokens por petición, así que pueden usar más fuentes.
- El usuario espera a que el PC esté encendido, y pueden ser días. Se compensa abriendo la app con las obras destacadas y los compositores de la precarga ya generados.
- La calidad depende del modelo local: se decide con las 10 fichas de prueba de F-22 antes del primer lote grande.
- El contrato `LlmProvider`, `LlmRouter`, la cuota y `ai_usage` del [ADR 0009](0009-reparto-de-la-ia.md) siguen valiendo sin cambios.
