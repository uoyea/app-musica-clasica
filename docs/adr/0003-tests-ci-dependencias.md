# 0003: Tests, CI y revisión de dependencias

**Estado:** Aceptado · **Fecha:** 2026-12-20

## Decisión

- **Integración:** la API se prueba contra un PostgreSQL real con Testcontainers y las migraciones aplicadas.
- **E2E:** Playwright prueba la web compilada en Android (Chromium), iPhone (WebKit) y escritorio (Chromium).
- **Cobertura:** mínimo del 80 % de líneas, sentencias y funciones en los servicios de la API, sumando unitarios e integración. El resto se mide, pero no bloquea.
- **CI:** en cada push a `main` y en cada pull request. Las actions van fijadas por SHA.
- **Dependencias:** `pnpm audit` falla con vulnerabilidades altas o críticas. Dependabot propone actualizaciones cada semana, con versiones de más de 7 días.

## Consecuencias

- Una vulnerabilidad nueva puede hacer fallar la CI sin haber tocado el código. Se actualiza la dependencia o se justifica aquí la excepción.
- Los tests de integración necesitan Docker.
