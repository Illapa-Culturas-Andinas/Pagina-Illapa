# Rendimiento de lectura pública v1

## Alcance y reproducción

Harness local, sin servicios pagados, para la base candidata `8e2d137c0ad7251e60cd8450ba0380705cc82a15`. Node 24.22.1, pnpm 11.28.11, Payload 3.93.0, Next.js 16.3.3 y PostgreSQL 17 en Docker Desktop. Las cifras locales no son un SLA ni predicen capacidad de producción.

Desde la raíz, con Docker Desktop activo:

```powershell
$env:PATH = 'C:\Users\User\.local\illapa-toolchain\node-v24.22.1-win-x64;' + $env:PATH
$env:PERF_PER_MODEL = '110' # 101..2500, por modelo y sitio
$env:PERF_REQUESTS = '96'   # 32..10000, por caso y concurrencia
pnpm.cmd --filter @illapa/cms perf:public
pnpm.cmd --filter @illapa/cms exec node --test perf/guard.test.mjs
pnpm.cmd --filter @illapa/cms exec tsc --noEmit -p perf/tsconfig.json
pnpm.cmd --filter @illapa/cms lint
pnpm.cmd --filter @illapa/cms typecheck
pnpm.cmd --filter @illapa/cms test
```

`perf:public` crea exclusivamente `illapa-perf-pg`, enlazado a `127.0.0.1:55432`, base `illapa_perf_test`, con credenciales sintéticas visibles en el script. Rechaza un contenedor o puerto 3102 ya ocupado. Ejecuta migraciones, fixture, `next build` estándar y `next start --port 3102`. Detiene su servidor y elimina solamente el contenedor que consiguió crear, incluso ante fallo. No acepta DATABASE_URL externa. Una terminación forzada del proceso requiere limpiar manualmente solo esos recursos propios.

Los resultados y medios quedan ignorados en `apps/cms/perf/results/`: `report.json`, `seed.log`, `build.log`, `server.log`, `benchmark.log`, `postgres.log`. No se borran automáticamente para conservar evidencia. Payload puede regenerar comentarios de `src/payload-types.ts` al inicializar; no incluir ese archivo en el cambio de rendimiento. No se consulta ningún endpoint externo.

## Fixture y seguridad

Volumen predeterminado: dos sitios activos `perf-a`, `perf-b`; 110 documentos por cada uno de los cinco modelos públicos, 550 por sitio / 1100 en total. Además, por sitio: doce categorías, doce etiquetas, una imagen gobernada generada con sharp, un settings publicado, diez enlaces de navegación principal y cinco de pie. Cada documento tiene cuerpo de unas 1200 letras, referencias a medio, categoría y etiqueta; cuatro modelos enlazan al primer destino. Pages agrega bloques prose y governed-image; Tours agrega itinerario y FAQ; Articles agrega fuentes sintéticas.

Este volumen es una **suposición de ensayo**: no hay cifras comerciales disponibles. Sirve para cruzar lotes SQL de 50 candidatos, paginar a posiciones intermedias/finales y superar la ventana de 100 páginas usando `limit=1`. No simula catálogos con millones de documentos, medios heterogéneos ni distribuciones reales de tráfico. Parámetros mayores permiten otro ensayo; anotar siempre ambos parámetros.

El contenido, las rutas y las asignaciones se construyen en orden fijo, sin aleatoriedad; IDs de versiones, timestamps, hashes y revisiones de medios los genera el workflow real y no son artefactos binariamente idénticos. Se usa la misma vía de los tests de contenido/medios: Local API para usuarios y membresías con `overrideAccess:false`; `editorialCommand` para crear/enviar/aprobar/publicar, con tres actores distintos; `uploadMedia` y `transitionMedia` para los medios. No se escriben directamente route_claims, revisiones, hashes ni evidencias editoriales. El fixture exige cero usuarios; no resetea bases existentes.

El guard verifica primero URL exacta local y después identidad real de PostgreSQL, OID y comentario JSON de propósito `illapa-disposable` con caducidad de seis horas (máximo aceptado: 24h). Reproduce el protocolo de `src/operations/disposableDatabase.ts`. No puede llamar directamente `matchesDisposableIdentity`: ese helper exige el nombre `illapa_disposable_<32 hex>`, incompatible con el nombre fijo asignado a esta unidad. La prueba negativa independiente cubre otro host, puerto, nombre, OID, marcador ausente y vencido.

## Método de medición

Servidor compilado de producción, sin `next dev`, con configuración y pool del producto intactos. Cliente y servidor comparten la máquina y PostgreSQL usa Docker Desktop; los tiempos incluyen transporte HTTP y lectura completa del cuerpo. Prueba secuencial de casos, trabajadores de circuito cerrado a concurrencias 1, 8 y 32, sin reintentos. Una solicitud de calentamiento por ruta antes de las tres concurrencias; p50/p95/p99 por rango más cercano. Con 96 muestras p99 se aproxima al máximo: no es una estimación estadística robusta de la cola. Se reportan solicitudes/segundo como dato auxiliar, sin umbral comercial inventado.

Por ambos sitios se prueban content de los cinco modelos, listing Pages primera/intermedia/última página con `limit=10`, página 100 con `limit=1`, rechazo 400 de página 101, listing de categorías, settings e image/card. El caso de ventana afirma `truncated=true`, `nextPage=null` y un elemento. El 400 esperado se distingue de error; errores son estados distintos del esperado o fallos de transporte, y 503 se cuenta aparte.

`pg_stat_statements` con `track=all` cuenta SQL real, incluidos BEGIN/COMMIT y configuración de timeout. Dos snapshots por lote calculan la diferencia de llamadas dividida entre peticiones. Se excluyen las consultas del observador que contienen `pg_stat`; no hay otras escrituras ni lectores durante los lotes. **SQL/petición es una media del lote**, no un tracing individual ni un percentil. El proceso observador tiene un pool separado y no consume el del servidor. El SQL de inicialización se excluye al medir después del calentamiento.

Para fallos se bloquea `sites` en una transacción propia con `ACCESS EXCLUSIVE` y se lanzan 32 lecturas. Se verifica en `pg_stat_activity` que al menos nueve conexiones están esperando un bloqueo: ocupa los nueve clientes utilizables del pool del servidor (maximo 10; el adaptador reserva uno para reconexion). Los lectores activos deben alcanzar `statement_timeout` y los en cola el timeout de adquisición (3000 ms). Todos deben responder 503 antes de 10 s (presupuesto público 8000 ms más tolerancia de planificación). El log PostgreSQL debe confirmar `canceling statement due to statement timeout`. Se libera el bloqueo en finally; luego 32 lecturas deben responder 200. Se comparan conexiones antes/después y se rechazan transacciones o bloqueos persistentes. Esto comprueba recuperación y ausencia de fuga observable en esta secuencia; no constituye una prueba de duración prolongada.

## Resultados ejecutados

Ensayo del 26-11-2026: Windows, 12 procesadores logicos, 16.86 GB RAM, Docker Desktop y PostgreSQL 17.12. Fixture de 110 por modelo/sitio, 1100 publicaciones. Completados 78 lotes, 7488 solicitudes y 269 respuestas 503, todas con concurrencia 32. Cero errores con concurrencias 1 y 8. El 400 esperado de pagina 101 no cuenta como error. Datos: [baseline-2026-11-26.json](../../apps/cms/perf/baseline-2026-11-26.json). SQL/intento incluye fallos; su descenso bajo saturacion no implica mayor eficiencia.

El comando completo termino exit 1 despues de medir la matriz, por una asercion incorrecta del harness que exigia diez clientes bloqueados. Una repeticion aislada muestreo las esperas y encontro nueve: Payload 3.93 reserva un cliente de su pool maximo de diez para reconexion (dependencia instalada: @payloadcms/db-postgres/dist/connect.js:7-38, sin release). Se corrigio la asercion para usar la capacidad util observada con un adaptador de igual configuracion, y se calienta el pool antes de comparar conexiones. No se repitio toda la matriz tras corregir esa comprobacion. El JSON original conserva honestamente fault=not completed. La prueba aislada usa fixture minimo, no el volumen de 1100.

| Caso | C | n | p50 ms | p95 ms | p99 ms | Errores | 503 | SQL/intento | req/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| perf-a/content/tours | 1 | 96 | 75.92 | 89.93 | 97.07 | 0 | 0 | 12 | 13 |
| perf-a/content/tours | 8 | 96 | 159.15 | 216.13 | 232.08 | 0 | 0 | 12 | 48 |
| perf-a/content/tours | 32 | 96 | 504.07 | 650.15 | 659.07 | 0 | 0 | 12 | 57 |
| perf-a/content/destinations | 1 | 96 | 56.92 | 66.05 | 86.6 | 0 | 0 | 11 | 18 |
| perf-a/content/destinations | 8 | 96 | 114.7 | 134.51 | 138.92 | 0 | 0 | 11 | 68 |
| perf-a/content/destinations | 32 | 96 | 464.54 | 642.61 | 655.51 | 0 | 0 | 11 | 63 |
| perf-a/content/experiences | 1 | 96 | 64.08 | 68.54 | 75.49 | 0 | 0 | 12 | 16 |
| perf-a/content/experiences | 8 | 96 | 131.68 | 151.01 | 158.32 | 0 | 0 | 12 | 61 |
| perf-a/content/experiences | 32 | 96 | 487.46 | 648.34 | 654.95 | 0 | 0 | 12 | 64 |
| perf-a/content/articles | 1 | 96 | 67.69 | 74.9 | 96.79 | 0 | 0 | 12 | 15 |
| perf-a/content/articles | 8 | 96 | 140.29 | 148.17 | 152.32 | 0 | 0 | 12 | 58 |
| perf-a/content/articles | 32 | 96 | 574.96 | 754.18 | 764.95 | 0 | 0 | 12 | 52 |
| perf-a/content/pages | 1 | 96 | 66.33 | 74.68 | 90.83 | 0 | 0 | 12 | 15 |
| perf-a/content/pages | 8 | 96 | 135.61 | 242.05 | 246.38 | 0 | 0 | 12 | 55 |
| perf-a/content/pages | 32 | 96 | 460.15 | 607.93 | 613.84 | 0 | 0 | 12 | 62 |
| perf-a/listing/first | 1 | 96 | 601.64 | 777.57 | 1631.43 | 0 | 0 | 109 | 2 |
| perf-a/listing/first | 8 | 96 | 1259.27 | 1526.12 | 1531.77 | 0 | 0 | 109 | 6 |
| perf-a/listing/first | 32 | 96 | 3703.24 | 4119.5 | 4231.62 | 15 | 15 | 91.97 | 8 |
| perf-a/listing/middle | 1 | 96 | 535.24 | 729.67 | 795.85 | 0 | 0 | 114 | 2 |
| perf-a/listing/middle | 8 | 96 | 1520.31 | 2244.81 | 2269.9 | 0 | 0 | 114 | 5 |
| perf-a/listing/middle | 32 | 96 | 3054.17 | 4160.04 | 4216.59 | 42 | 42 | 64.13 | 9 |
| perf-a/listing/last | 1 | 96 | 733.98 | 1015.13 | 1566.71 | 0 | 0 | 119 | 1 |
| perf-a/listing/last | 8 | 96 | 1766.58 | 1935.52 | 2097.56 | 0 | 0 | 119 | 4 |
| perf-a/listing/last | 32 | 96 | 3071.78 | 4231.94 | 4501.66 | 39 | 39 | 70.66 | 9 |
| perf-a/listing/window | 1 | 96 | 189.62 | 212.93 | 269.53 | 0 | 0 | 29 | 5 |
| perf-a/listing/window | 8 | 96 | 693.4 | 834.95 | 842.47 | 0 | 0 | 29 | 12 |
| perf-a/listing/window | 32 | 96 | 2336.26 | 2964.8 | 2999.76 | 0 | 0 | 29 | 12 |
| perf-a/listing/outside-window | 1 | 96 | 3.84 | 5.55 | 7.77 | 0 | 0 | 0 | 258 |
| perf-a/listing/outside-window | 8 | 96 | 15.48 | 26.93 | 28.25 | 0 | 0 | 0 | 471 |
| perf-a/listing/outside-window | 32 | 96 | 59.15 | 77.24 | 79.6 | 0 | 0 | 0 | 506 |
| perf-a/listing/taxonomy | 1 | 96 | 210.49 | 294.24 | 1243.2 | 0 | 0 | 61 | 4 |
| perf-a/listing/taxonomy | 8 | 96 | 255.15 | 321.47 | 336.71 | 0 | 0 | 61 | 30 |
| perf-a/listing/taxonomy | 32 | 96 | 1240.44 | 1655 | 1683.5 | 0 | 0 | 61 | 25 |
| perf-a/settings | 1 | 96 | 571.14 | 706.14 | 798.8 | 0 | 0 | 132 | 2 |
| perf-a/settings | 8 | 96 | 1159.22 | 1818.46 | 1844.27 | 0 | 0 | 132 | 7 |
| perf-a/settings | 32 | 96 | 3083.57 | 4653.67 | 4776.71 | 33 | 33 | 86.63 | 9 |
| perf-a/image | 1 | 96 | 105.6 | 239.84 | 449.13 | 0 | 0 | 16 | 8 |
| perf-a/image | 8 | 96 | 258.89 | 365.25 | 413.57 | 0 | 0 | 16 | 29 |
| perf-a/image | 32 | 96 | 1107.81 | 1552.81 | 1580.14 | 0 | 0 | 16 | 25 |
| perf-b/content/tours | 1 | 96 | 79.16 | 159.76 | 182.44 | 0 | 0 | 12 | 11 |
| perf-b/content/tours | 8 | 96 | 179.4 | 243.12 | 253.94 | 0 | 0 | 12 | 43 |
| perf-b/content/tours | 32 | 96 | 621.62 | 825.85 | 837.07 | 0 | 0 | 12 | 47 |
| perf-b/content/destinations | 1 | 96 | 57.59 | 89.84 | 130.53 | 0 | 0 | 11 | 16 |
| perf-b/content/destinations | 8 | 96 | 112.96 | 165.83 | 170.88 | 0 | 0 | 11 | 68 |
| perf-b/content/destinations | 32 | 96 | 496.13 | 673.73 | 697.57 | 0 | 0 | 11 | 62 |
| perf-b/content/experiences | 1 | 96 | 62 | 88 | 117.78 | 0 | 0 | 12 | 16 |
| perf-b/content/experiences | 8 | 96 | 125.81 | 188.8 | 192.45 | 0 | 0 | 12 | 59 |
| perf-b/content/experiences | 32 | 96 | 526.5 | 754.53 | 771.37 | 0 | 0 | 12 | 55 |
| perf-b/content/articles | 1 | 96 | 58.46 | 83.48 | 98.47 | 0 | 0 | 12 | 17 |
| perf-b/content/articles | 8 | 96 | 152.61 | 210.18 | 219.12 | 0 | 0 | 12 | 50 |
| perf-b/content/articles | 32 | 96 | 535.74 | 759.78 | 773.89 | 0 | 0 | 12 | 55 |
| perf-b/content/pages | 1 | 96 | 63.66 | 91.22 | 140.55 | 0 | 0 | 12 | 15 |
| perf-b/content/pages | 8 | 96 | 183.2 | 276.93 | 285.8 | 0 | 0 | 12 | 42 |
| perf-b/content/pages | 32 | 96 | 584.2 | 750.01 | 756.72 | 0 | 0 | 12 | 51 |
| perf-b/listing/first | 1 | 96 | 655.99 | 787.98 | 927.48 | 0 | 0 | 109 | 2 |
| perf-b/listing/first | 8 | 96 | 1593.26 | 1841.3 | 1883.48 | 0 | 0 | 109 | 5 |
| perf-b/listing/first | 32 | 96 | 3104.43 | 4447.54 | 4522.22 | 42 | 42 | 61.31 | 8 |
| perf-b/listing/middle | 1 | 96 | 690.2 | 804.41 | 899.71 | 0 | 0 | 114 | 1 |
| perf-b/listing/middle | 8 | 96 | 1623.86 | 1835.65 | 2032.26 | 0 | 0 | 114 | 5 |
| perf-b/listing/middle | 32 | 96 | 3084.99 | 4689.24 | 4780.87 | 42 | 42 | 64.13 | 9 |
| perf-b/listing/last | 1 | 96 | 713.76 | 837.91 | 927.65 | 0 | 0 | 119 | 1 |
| perf-b/listing/last | 8 | 96 | 1693.98 | 2322.3 | 2411.94 | 0 | 0 | 119 | 4 |
| perf-b/listing/last | 32 | 96 | 3126.24 | 4972.12 | 5063.85 | 42 | 42 | 66.94 | 7 |
| perf-b/listing/window | 1 | 96 | 204.39 | 366.87 | 596.01 | 0 | 0 | 29 | 5 |
| perf-b/listing/window | 8 | 96 | 582.98 | 778.59 | 914.35 | 0 | 0 | 29 | 13 |
| perf-b/listing/window | 32 | 96 | 2049.72 | 2630.51 | 2644.72 | 0 | 0 | 29 | 15 |
| perf-b/listing/outside-window | 1 | 96 | 2.95 | 4.29 | 4.83 | 0 | 0 | 0 | 338 |
| perf-b/listing/outside-window | 8 | 96 | 13.93 | 21.33 | 21.97 | 0 | 0 | 0 | 523 |
| perf-b/listing/outside-window | 32 | 96 | 55.66 | 66.99 | 68.34 | 0 | 0 | 0 | 512 |
| perf-b/listing/taxonomy | 1 | 96 | 150.39 | 235.5 | 268.62 | 0 | 0 | 61 | 6 |
| perf-b/listing/taxonomy | 8 | 96 | 283.37 | 379.41 | 383.87 | 0 | 0 | 61 | 28 |
| perf-b/listing/taxonomy | 32 | 96 | 1063.49 | 1418.47 | 1441.47 | 0 | 0 | 61 | 28 |
| perf-b/settings | 1 | 96 | 505.66 | 663.96 | 708.31 | 0 | 0 | 132 | 2 |
| perf-b/settings | 8 | 96 | 1001.37 | 1342.87 | 1413.2 | 0 | 0 | 132 | 8 |
| perf-b/settings | 32 | 96 | 3333.72 | 3892.93 | 3906.92 | 14 | 14 | 112.75 | 9 |
| perf-b/image | 1 | 96 | 80.66 | 129.86 | 167.95 | 0 | 0 | 16 | 12 |
| perf-b/image | 8 | 96 | 196.6 | 224.76 | 234.99 | 0 | 0 | 16 | 41 |
| perf-b/image | 32 | 96 | 695.11 | 955.18 | 962.73 | 0 | 0 | 16 | 42 |

## Hallazgos de capacidad

- **P2, listing:** apps/cms/src/public/catalog.ts:130 y :135 proyectan cada resultado mediante projectRoute. Primera/intermedia/ultima pagina requieren 109/114/119 consultas por respuesta correcta de diez elementos. Hay 503 con concurrencia 32 en ambos sitios. Es un limite de capacidad local observado; no demuestra un fallo de integridad ni incumplimiento de un SLA comercial.
- **P2, settings:** apps/cms/src/public/catalog.ts:180 y :186 resuelven destinos individualmente: 132 consultas por respuesta con diez destinos unicos; 33/96 y 14/96 respuestas 503 con concurrencia 32. El log del servidor acredita agotamiento de adquisicion: cannot begin transaction: timeout exceeded when trying to connect. Timeout configurado en apps/cms/src/payload.config.ts:52.
- Las respuestas 503 protegen ante sobrecarga. No se encontraron defectos de contrato en las respuestas positivas. No se modifico codigo de producto ni se amplio el pool. La reserva de un cliente es del adaptador y no una fuga acumulativa observada.

## Validacion y limites

Ejecutados: pnpm.cmd --filter @illapa/cms lint (exit 0), typecheck (exit 0), test (exit 0, 70/70); exec tsc --noEmit -p perf/tsconfig.json (exit 0); exec node --test perf/guard.test.mjs (exit 0, 1/1). Next build estandar paso con TypeScript, y se midio next start real en 3102. Los primeros errores al comprobar TypeScript aisladamente eran causados por omitir las declaraciones generadas de Payload; incluirlas resolvio esa comprobacion.

No ejecutado: suites completas de integracion ajenas al fixture, E2E del panel, prueba de larga duracion, entornos remotos, CI, revision independiente, push, PR, deploy, DNS o produccion.

## Repeticion aislada de timeout y recuperacion

Ejecutada con exit 0 despues de corregir la expectativa de capacidad util:

```powershell
$env:PERF_FAULT_ONLY = '1'
$env:PERF_PER_MODEL = '1'
pnpm.cmd --filter @illapa/cms perf:public
Remove-Item Env:\PERF_FAULT_ONLY
Remove-Item Env:\PERF_PER_MODEL
```

Este modo conserva migraciones, actores, medios, taxonomias y build de produccion; crea un documento por modelo/sitio (diez publicaciones), para aislar el pool de la cardinalidad. No sustituye las cifras de volumen de la matriz. Evidencia persistida: [fault-2026-11-26.json](../../apps/cms/perf/fault-2026-11-26.json).

| Verificacion | Resultado real |
| --- | --- |
| Pool maximo / reserva observada / clientes utilizables | 10 / 1 / 9 |
| Clientes simultaneos esperando bloqueo de sites | 9 |
| Respuestas con bloqueo | 32/32 HTTP 503 |
| Tiempo minimo / maximo de respuesta bloqueada | 3049.23 / 4106.50 ms |
| Cancelaciones statement_timeout en log PostgreSQL | 9 |
| Lecturas posteriores a liberar bloqueo | 32/32 HTTP 200 |
| Conexiones ajenas a consulta observadora, antes/despues | 11 / 12, todas idle |
| idle in transaction o esperas Lock despues | 0 |

La conexion adicional corresponde al cliente locker del observador ya devuelto a su pool, distinto del servidor. No hubo crecimiento acumulativo observado ni transacciones retenidas. El guard, el presupuesto y los timeouts no se desactivaron. La matriz original no se repitio tras corregir el harness; no se afirma exit 0 para aquella ejecucion completa. Dos intentos previos del harness fallaron por exigir diez bloqueos; sus fallos no se presentan como errores de producto.

Verificada limpieza: sin contenedor illapa-perf-pg y sin listener en 3102. El resultado no cubre fallos sostenidos ni prueba por separado el agotamiento del presupuesto total de 8000 ms mediante multiples sentencias inferiores a 4000 ms; si se necesita esa propiedad, requiere otro escenario de fallo.