# 0008: Margen de 30 segundos al renovar la sesión

**Estado:** Aceptado · **Fecha:** 2026-12-25

## Contexto

Según el [ADR 0006](0006-sesiones-y-dominio-comun.md), todo segundo uso de un token de refresco cierra la sesión. Pero la web renueva la sesión cada vez que se carga una página. Si se cambia de página mientras esa renovación está en marcha, el navegador corta la petición. La API ya ha cambiado el token, pero la cookie nueva no llega, y la página siguiente renueva con el token anterior: la API lo toma por una copia robada y cierra la sesión. Web Locks y `keepalive` no lo evitan, porque el bloqueo se suelta al salir de la página. Los tests E2E lo reproducen al recargar o volver atrás deprisa.

## Decisión

- La tabla `sessions` guarda `rotated_at`: cuándo se cambió cada token por otro.
- Si se presenta un token cambiado hace menos de 30 segundos y la sesión sigue abierta, la API da otro token nuevo de la misma sesión, sin cerrarla ni registrar una reutilización.
- Al usar después cualquiera de los tokens válidos de la sesión, los demás se anulan. Si alguien presenta uno de ellos, se cierra la sesión, como hasta ahora.
- Un token anulado al cerrar la sesión no tiene margen: cerrar sesión sigue cortando el acceso al momento.

## Consecuencias

- Quien robe la cookie y la use en esos 30 segundos consigue un token sin que salte la alarma. En cuanto el usuario legítimo o el ladrón vuelvan a renovar, el token del otro se anula, y si este lo usa, la sesión se cierra. La cookie es `HttpOnly`, así que robarla ya exige acceso al equipo o a la red.
- Durante unos segundos, una sesión puede tener dos tokens válidos.
- Hace falta una migración para añadir `rotated_at`.
