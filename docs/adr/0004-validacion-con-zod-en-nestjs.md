# 0004: Validación con Zod en NestJS

**Estado:** Aceptado · **Fecha:** 2026-12-24

## Contexto

La API valida toda entrada con Zod. `nestjs-zod` 5.6 solo admite NestJS 10 y 11, y aquí se usa el 12.

## Decisión

Se usa el `StandardSchemaValidationPipe` que trae NestJS 12, con el esquema en el decorador: `@Body({ schema })`. No se añade ninguna librería.

Los esquemas de entrada son `z.strictObject`, para rechazar los campos desconocidos. El pipe se configura con una `exceptionFactory` propia que responde con nuestro `code`.

## Consecuencias

- `@nestjs/swagger` 12 documenta la entrada a partir del mismo esquema.
- Sin `schema` en el decorador, el pipe no valida nada. Los tests de cada endpoint comprueban que rechaza entradas no válidas.
