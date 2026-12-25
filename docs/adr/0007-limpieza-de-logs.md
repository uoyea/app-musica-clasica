# 0007: Limpieza de logs sin librería de tareas programadas

**Estado:** Aceptado · **Fecha:** 2026-12-25

## Contexto

F-18 guarda los logs técnicos en `app_logs` y los borra a los 90 días, con una limpieza diaria. Nest no trae un programador de tareas: haría falta `@nestjs/schedule`, que no está entre las dependencias aprobadas. `pg_cron` ataría la app a una extensión de PostgreSQL que el alojamiento tendría que ofrecer.

## Decisión

Un servicio de la API borra los logs de más de 90 días al arrancar y después cada 24 horas, con `setInterval`. El temporizador se para al cerrar la app y no impide que el proceso termine (`unref`). El borrado es una sola consulta por fecha.

## Consecuencias

- No hay dependencia nueva.
- No se elige la hora: la limpieza va según cuándo arrancó la API. Un log puede durar algo más de 90 días, como mucho un día más.
- Con varias instancias de la API, cada una lanza su borrado. No hace daño: borrar por fecha da el mismo resultado aunque se repita.
- Si un día hace falta una hora fija u otras tareas programadas, se revisa esta decisión.
