# 7. Los límites de peticiones se cuentan en PostgreSQL

Aceptada el 2026-12-20.

## Contexto

Los límites en memoria se pierden al reiniciar y no valen con más de una réplica. La alternativa habitual es Redis.

## Decisión

Las ventanas se cuentan en una tabla sin registro de escritura (`UNLOGGED`) de la base que ya existe, con una ventana en memoria delante de cada proceso (`SharedLimiter`, en `packages/kernel/src/rate-limit.ts`).

## Consecuencias

Ningún servicio nuevo que desplegar, respaldar ni vigilar. A cambio, cada petición limitada cuesta una escritura en la base; si la base no responde, cada proceso sigue limitando con su ventana local. Si el tráfico creciera mucho, Redis volvería a ser la opción.
