# 0006: Sesiones y dominio común

**Estado:** Aceptado · **Fecha:** 2026-12-24

## Contexto

F-01 pide un token de acceso solo en memoria y un token de refresco de un solo uso en una cookie. Si alguien presenta uno ya usado, la sesión se cierra. Pero dos pestañas comparten la cookie y pueden renovarla a la vez.

## Decisión

- El navegador solo habla con la web. Next.js reenvía `/api/*` a la API, así que la cookie es del mismo dominio y no hace falta CORS.
- La API no da ningún margen: todo segundo uso de un token cierra la sesión. El [ADR 0008](0008-margen-al-renovar-la-sesion.md) cambia esto: hay un margen de 30 segundos.
- La web evita las renovaciones simultáneas con Web Locks, que coordina las pestañas, y con `keepalive`, para que la respuesta llegue aunque se cambie de página.
- Una segunda cookie, `has_session=1`, legible y sin datos, dice a la web si merece la pena renovar. Así los visitantes no hacen peticiones a la API.

## Consecuencias

- Si la red se corta justo al renovar, el navegador puede quedarse con un token ya usado y habrá que volver a entrar.
- Next.js reenvía `X-Forwarded-For` tal cual, sin añadir la IP. `TRUST_PROXY` cuenta solo los proxies de delante que sí la añaden. Con un valor de más, cualquiera podría falsear su IP y saltarse el límite de peticiones.
