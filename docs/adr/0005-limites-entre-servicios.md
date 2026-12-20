# 5. Cada servicio hace una cosa y el código común vive una vez

Aceptada.

## Contexto

Tres aplicaciones (web, CMS, API) empezaban a copiarse código y a repartirse las integraciones sin criterio.

## Decisión

La web solo presenta y cuida el SEO, y solo lee del CMS y de la API. El CMS solo gestiona contenido. La API concentra las integraciones y los datos que no son contenido. Lo que usan dos o más vive en `packages/kernel` (utilidades) o `packages/contracts` (contratos) y se importa por su nombre.

## Consecuencias

El CI lo hace cumplir: `eslint.boundaries.mjs` impide que una aplicación importe de otra y `pnpm duplicates` falla si el código repetido supera el 0,5 %. A cambio, un cambio en un paquete común obliga a recompilarlo y afecta a todas las aplicaciones.
