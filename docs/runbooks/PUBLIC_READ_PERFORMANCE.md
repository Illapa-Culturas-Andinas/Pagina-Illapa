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

## TER-34: protocolo ampliado (27-11-2026)

La base de producto de este ensayo es `d681e88eee6e32c0249c831d128ffc25e92541ba`.
Los commits de instrumentaci?n anteriores a la optimizaci?n no cambian lectores p?blicos.
El fixture ampliado conserva 110 documentos por modelo y sitio, a?ade 220 registros
por sitio repartidos entre dos versiones expuestas del tipo `guide` (440 registros),
publicados por actores separados mediante el workflow real. A?ade los seis bloques
sem?nticos de Pages, CTA de Tours, logo y submen?. Incluye un borrador, una p?gina
con medio retirado y un registro retirado por sitio.

El baseline se mide ANTES de modificar los lectores; el arn?s mantiene la misma base,
IDs, versiones, eventos y medios al reconstruir el servidor con el c?digo optimizado.
Las capturas comparan estado y cuerpo HTTP completo en base64, sin normalizar JSON ni
eliminar campos. Cubren contenido de los cinco modelos, listados, settings, t?rmino,
registro, registros e imagen; adem?s borrador, retirada, medio retirado, registro de
otro sitio, sitio no permitido y evidencia manipulada (503). La manipulaci?n de huella
usa exclusivamente la base desechable atestiguada; una transacci?n desactiva y repone
los triggers para cambiar el dato de ensayo y `finally` restaura la huella original.
No se debilitan los triggers de producto.

`before/after-explain.json` contiene planes JSON con ANALYZE y BUFFERS de la ventana,
la consulta de candidatos con eventos/revisiones y la publicaci?n declarativa.
`before/after-sql.json` guarda las treinta sentencias normalizadas m?s repetidas,
con llamadas, tiempo SQL y bloques. Se resetean las estad?sticas tras preparar las
capturas y antes de la matriz. SQL/solicitud sigue siendo una media por lote,
incluyendo transacciones y configuraci?n de timeout, excluyendo el observador
por `pg_stat`. Referencias: documentaci?n oficial PostgreSQL 17 de
[pg_stat_statements](https://www.postgresql.org/docs/17/pgstatstatements.html) y
[EXPLAIN](https://www.postgresql.org/docs/17/using-explain.html).

`before/after-resources.json` muestrea mientras se ejecutan solicitudes: CPU acumulada,
working set y memoria privada del PID Node que escucha 3102; CPU y memoria del contenedor
mediante `docker stats`; conexiones por estado/espera mediante `pg_stat_activity`.
El muestreo usa procesos observadores y tiene coste propio, id?ntico en ambas fases;
no es un perfilador continuo ni garantiza capturar todos los picos. CPU de Node se
expresa en segundos acumulados; su diferencia dividida por el intervalo da utilizaci?n
de un n?cleo. Las conexiones activas medidas DESPU?S del lote suelen ser solo el
observador; utilizar las muestras durante carga para evaluar ocupaci?n.
`*-partial.json` conserva cada lote completado si una fase falla.

Se ejecuta en una m?quina compartida: hay otro agente compilando/probando. Los tiempos
son evidencia local provisional y el coordinador debe repetir la matriz final con la
m?quina libre. Con n=256 por caso/concurrencia, p99 cae aproximadamente en las tres
muestras mayores: permite detectar regresiones grandes pero no acredita una cola
estable ni un SLA. No se ha ampliado pool, timeout, memoria ni infraestructura.

Para repetir la matriz del c?digo actual con Docker activo:

```powershell
$env:PATH = 'C:\Users\User\.local\illapa-toolchain\node-v24.22.1-win-x64;' + $env:PATH
Remove-Item Env:PERF_COMPARE,Env:PERF_SMOKE,Env:PERF_QUERY_ONLY -ErrorAction SilentlyContinue
$env:PERF_PER_MODEL = '110'
$env:PERF_REQUESTS = '256'
$env:PERF_LABEL = 'current'
pnpm.cmd --filter @illapa/cms perf:public
```

Para comparar dos revisiones sobre el MISMO fixture, iniciar desde el commit de
instrumentaci?n sin optimizaci?n con `PERF_COMPARE=1` y sin `PERF_LABEL`. Tras aparecer
`perf/results/baseline-ready`, aplicar el cambio de lectores en ese checkout y crear
`perf/results/continue-after`. El arn?s detiene el servidor anterior, reconstruye,
arranca el nuevo, exige igualdad binaria de capturas y repite la matriz/fallo/recuperaci?n.
No resiembra datos ni reutiliza cach?s entre servidores. Al iniciar elimina ?nicamente
sus dos archivos de se?al antiguos, y al finalizar elimina su contenedor.

La regresi?n de consultas no usa l?mites de tiempo ni percentiles:

```powershell
Remove-Item Env:PERF_COMPARE,Env:PERF_SMOKE,Env:PERF_LABEL -ErrorAction SilentlyContinue
$env:PERF_QUERY_ONLY = '1'
$env:PERF_PER_MODEL = '11'
# Sin PERF_COMPARE ni PERF_SMOKE; no ejecutar junto con otra instancia del arn?s.
pnpm.cmd --filter @illapa/cms perf:public
```

Este modo ejecuta `test/perf-query-budget.integration.ts` contra HTTP real y
pg_stat_statements, despu?s del calentamiento, con diez elementos devueltos por listado.
Los m?ximos son espec?ficos del fixture y los endpoints ensayados: no limitan de forma
universal jerarqu?as, relaciones o versiones arbitrarias. Se puede ejecutar localmente
o en CI con Docker, sin servicios externos.


### Cambio y l?mites de la optimizaci?n

`public/read-cache.ts` comparte IO de versiones nativas y medios, incluidos misses,
solo en el `PublicContext` de UN intento MVCC. Cada reintento y cada solicitud crean
otro contexto. Las claves incluyen colecci?n/versi?n para versiones y sitio/id para
medios. Cada mapa retiene como m?ximo 512 entradas; una lectura mayor devuelve todas
sus filas y solo limita lo retenido. No guarda DTO, aprobaciones derivadas ni respuestas.
Cada consumidor conserva la comprobaci?n de padre, sitio, ruta, huella y medio efectivo.
Las versiones le?das en lote por `availableRoutes` alimentan las proyecciones siguientes;
se evitan los COUNT innecesarios de `findVersions` con `pagination:false`.

`checkBudget` sigue comprobando el reloj en cada llamada. Solo evita ejecutar otra
sentencia `set_config` si el valor es id?ntico al ya configurado en esa transacci?n.
Cuando quedan menos de 4000 ms, vuelve a reducir el timeout seg?n el presupuesto.
No cambia ni el timeout SQL de 4000 ms, ni el presupuesto p?blico de 8000 ms, ni el
pool m?ximo de diez (nueve clientes utilizables con la reserva del adaptador).

No se reduce el lote de cincuenta candidatos ni se sustituye `projectRoute` por una
proyecci?n parcial: ambas modificaciones podr?an cambiar las respuestas cuando la
evidencia o una relaci?n es inconsistente. El N+1 de consultas a versiones/medios
repetidos disminuye; permanecen las consultas de propietario y relaciones por ruta.
Una futura agrupaci?n de estas ?ltimas requiere otro diferencial completo.

No se a?ade ?ndice: EXPLAIN del fixture da 0,114 ms para la ventana, 0,694 ms para
candidatos con evidencia y 3,24 ms para la consulta declarativa ensayada. El plan de
rutas usa `route_one_published_owner` y `route_events_owner`; el coste de recorridos y
ordenaci?n a este volumen no justifica otra migraci?n. Esto no demuestra suficiencia
para cat?logos de millones de filas ni para historiales mucho mayores.

La regresi?n de memoizaci?n tambi?n puede ejecutarse sin un servidor ni datos reales:

```powershell
pnpm.cmd --filter @illapa/cms exec payload run test/perf-cache.integration.ts
```

Utiliza dobles del adaptador para verificar reutilizaci?n, misses, separaci?n por
colecci?n/sitio/solicitud y resultados de 600 entradas sin truncamiento al expulsar.
El presupuesto SQL real lo prueba por separado el modo `PERF_QUERY_ONLY` descrito arriba.


### Resultados TER-34 ejecutados y gates pendientes

96 lotes por fase, 24 576 solicitudes por fase, n=256 por caso/concurrencia. Baseline: 1003 errores, todos 503. Despu?s: 318 errores (317 respuestas 503 y un fallo de transporte). Las 42 capturas de estado y cuerpo completo son id?nticas. **La aceptaci?n de rendimiento NO se cumple en esta ejecuci?n compartida**: la ?ltima p?gina del primer sitio tuvo 60 errores a concurrencia 8 y 256 a concurrencia 32; la ventana siguiente tuvo dos errores a concurrencia 1. No se reemplazaron esas muestras.

Datos completos para ambos sitios y todas las concurrencias: [antes](../../apps/cms/perf/evidence-2026-11-27/before-report.json), [despu?s](../../apps/cms/perf/evidence-2026-11-27/after-report.json), [manifiesto](../../apps/cms/perf/evidence-2026-11-27/manifest.json), [recursos por lote](../../apps/cms/perf/evidence-2026-11-27/resources-summary.json). SQL normalizado, EXPLAIN y capturas est?n junto a esos JSON.

Tabla del primer sitio: todos los casos a C8, m?s C1/C32 de listados y settings. Cada celda es antes ? despu?s; SQL es media por intento, req/s est? redondeado.

| Caso | C | SQL | p50 ms | p95 ms | p99 ms | req/s | Errores | 503 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| content/tours | 8 | 12 ? 8 | 152.56 ? 106.21 | 183.52 ? 139.55 | 220.59 ? 181.99 | 51 ? 74 | 0 ? 0 | 0 ? 0 |
| content/destinations | 8 | 13 ? 8 | 117.58 ? 76.31 | 138.14 ? 98.48 | 149.2 ? 139.81 | 68 ? 101 | 0 ? 0 | 0 ? 0 |
| content/experiences | 8 | 12 ? 8 | 87.88 ? 79.41 | 166.86 ? 102.88 | 207.9 ? 118.06 | 76 ? 99 | 0 ? 0 | 0 ? 0 |
| content/articles | 8 | 12 ? 8 | 100.55 ? 68.47 | 123.42 ? 87.73 | 189.61 ? 133.65 | 77 ? 113 | 0 ? 0 | 0 ? 0 |
| content/pages | 8 | 12 ? 8 | 150.79 ? 94.24 | 178.75 ? 130.58 | 191.63 ? 137.07 | 53 ? 82 | 0 ? 0 | 0 ? 0 |
| listing/first | 1 | 109 ? 28 | 508.03 ? 136.88 | 856.7 ? 189.37 | 2054.17 ? 206.71 | 2 ? 7 | 0 ? 0 | 0 ? 0 |
| listing/first | 8 | 109 ? 28 | 2006 ? 371.62 | 2487.94 ? 462.42 | 2573.34 ? 507.43 | 4 ? 21 | 0 ? 0 | 0 ? 0 |
| listing/first | 32 | 53.65 ? 28 | 3096.41 ? 1510.97 | 5249.43 ? 1837.83 | 5377.78 ? 1979.93 | 8 ? 20 | 130 ? 0 | 130 ? 0 |
| listing/middle | 1 | 112.09 ? 30 | 573.27 ? 138.74 | 919.05 ? 206.15 | 8072.59 ? 229.99 | 1 ? 7 | 7 ? 0 | 7 ? 0 |
| listing/middle | 8 | 114 ? 30 | 1844.98 ? 623.78 | 2443.63 ? 1057.57 | 2836.74 ? 1101.77 | 4 ? 11 | 0 ? 0 | 0 ? 0 |
| listing/middle | 32 | 60.12 ? 30 | 3132.52 ? 2811.66 | 4987.46 ? 3493.15 | 5233.47 ? 3632.18 | 8 ? 11 | 121 ? 0 | 121 ? 0 |
| listing/last | 1 | 119 ? 32 | 561.32 ? 263.37 | 763.71 ? 483.53 | 855.34 ? 766.34 | 2 ? 3 | 0 ? 0 | 0 ? 0 |
| listing/last | 8 | 119 ? 26.96 | 2522.87 ? 1027.8 | 4191.63 ? 9891.4 | 5547.62 ? 12013.25 | 3 ? 3 | 0 ? 60 | 0 ? 60 |
| listing/last | 32 | 1.97 ? 1.59 | 8519.67 ? 8912.02 | 15346.38 ? 15350.36 | 18923.74 ? 16163.91 | 3 ? 3 | 256 ? 256 | 256 ? 255 |
| listing/window | 1 | 29 ? 14.77 | 214.28 ? 2928.09 | 4706.53 ? 6375.88 | 5758.5 ? 7908.07 | 1 ? 0 | 0 ? 2 | 0 ? 2 |
| listing/window | 8 | 29 ? 14 | 699.29 ? 395.03 | 960.64 ? 742.73 | 1104.33 ? 830.05 | 11 ? 18 | 0 ? 0 | 0 ? 0 |
| listing/window | 32 | 27.64 ? 14 | 3033.73 ? 2262.79 | 3912.76 ? 2864.17 | 4128.79 ? 2871.61 | 10 ? 15 | 12 ? 0 | 12 ? 0 |
| listing/outside-window | 1 | 0 ? 0 | 2.92 ? 2.42 | 4.59 ? 3.61 | 5.8 ? 3.86 | 321 ? 394 | 0 ? 0 | 0 ? 0 |
| listing/outside-window | 8 | 0 ? 0 | 26.37 ? 9.12 | 37.94 ? 25.8 | 48.86 ? 37.77 | 289 ? 614 | 0 ? 0 | 0 ? 0 |
| listing/outside-window | 32 | 0 ? 0 | 105.33 ? 39.04 | 125.05 ? 53.96 | 126.83 ? 58.55 | 287 ? 736 | 0 ? 0 | 0 ? 0 |
| records | 8 | 10 ? 7 | 86.79 ? 30.79 | 129.7 ? 42.91 | 179.72 ? 114.06 | 89 ? 234 | 0 ? 0 | 0 ? 0 |
| record | 8 | 10 ? 7 | 47.25 ? 32.78 | 68.78 ? 49.03 | 142.22 ? 81.73 | 157 ? 226 | 0 ? 0 | 0 ? 0 |
| term | 8 | 13 ? 10 | 92.82 ? 40.07 | 130.52 ? 55.43 | 156.01 ? 108.69 | 83 ? 184 | 0 ? 0 | 0 ? 0 |
| listing/taxonomy | 1 | 61 ? 38 | 195.91 ? 63.06 | 261.75 ? 99.9 | 284.11 ? 112.03 | 5 ? 15 | 0 ? 0 | 0 ? 0 |
| listing/taxonomy | 8 | 61 ? 38 | 286.09 ? 137.42 | 387.7 ? 254.93 | 446.09 ? 268.83 | 27 ? 51 | 0 ? 0 | 0 ? 0 |
| listing/taxonomy | 32 | 61 ? 38 | 1183.34 ? 640.78 | 1552.38 ? 842.91 | 1642.87 ? 870.12 | 26 ? 46 | 0 ? 0 | 0 ? 0 |
| settings | 1 | 138 ? 51 | 600.62 ? 236.03 | 784.24 ? 567.92 | 903.74 ? 1290.03 | 2 ? 4 | 0 ? 0 | 0 ? 0 |
| settings | 8 | 138 ? 51 | 1140.61 ? 657.24 | 1409.74 ? 1691.03 | 1465.15 ? 2664.56 | 7 ? 10 | 0 ? 0 | 0 ? 0 |
| settings | 32 | 103.5 ? 51 | 3912.29 ? 2170.39 | 4472.71 ? 2483.05 | 4514.82 ? 2593.92 | 8 ? 14 | 64 ? 0 | 64 ? 0 |
| image | 8 | 14 ? 9 | 173.17 ? 98.29 | 217.39 ? 162.38 | 229.9 ? 174.8 | 45 ? 74 | 0 ? 0 | 0 ? 0 |

Los lotes exitosos C1 muestran SQL 109?28 (primera), 114?30 (intermedia), 119?32 (?ltima), 138?51 (settings), 61?38 (taxonom?as), 13?10 (t?rmino), 10?7 (registro), 12?8 (Tours) y 14?9 (imagen). El descenso SQL bajo fallos no representa eficiencia.

El observador registr? un hueco de 72 s durante la ?ltima p?gina fallida. El log registra timeouts de adquisici?n del pool; las muestras muestran conexiones esperando al cliente dentro de transacciones. Una consulta posterior a pg_stat_activity mostr? una consulta de versiones de unos 110 ms, sin bloqueos persistentes. No se ha aislado la causa del hueco: no se atribuye exclusivamente a otro proceso ni exclusivamente al lector.

La prueba de bloqueo del baseline pas?: 32 respuestas 503 y recuperaci?n 32/32 200, sin fuga observable. El cierre despu?s **fall?**: las 32 lecturas bloquearon/fallaron con 503 en ?4048 ms, pero solo se muestrearon ocho esperas frente a nueve esperadas; la aserci?n interrumpi? la recuperaci?n. El JSON conserva este resultado incompleto y el comando global termin? exit1. El arn?s ahora conserva la recuperaci?n aunque falle un gate previo, y sigue devolviendo exit1 si falla cualquiera: no rebaja la aserci?n. La repetici?n aislada se informa separadamente; nunca sustituye el resultado de volumen.

### Presupuestos propuestos para aceptaci?n humana

**Propuesta, no SLA aprobado ni gate satisfecho.** Carga normal: hasta ocho solicitudes simult?neas por instancia, cada endpoint por separado en circuito cerrado, fixture de 110 documentos/modelo/sitio y listados de diez elementos. Medir n?256 y repetir con m?quina libre antes de aceptar. No hay distribuci?n comercial real disponible. Cero errores y cero 503 por saturaci?n evitable a esa carga.

| Familia | SQL m?ximo/solicitud en fixture | p95 propuesto C8 | p99 propuesto C8 |
| --- | ---: | ---: | ---: |
| Content | 16 | 300 ms | 500 ms |
| Listing Pages, hasta ?ltima p?gina | 45 | 1500 ms | 2000 ms |
| Listing taxonom?as | 50 | 500 ms | 800 ms |
| Settings | 65 | 1000 ms | 1500 ms |
| Term, records y record | 14 | 300 ms | 500 ms |
| Image/card | 16 | 300 ms | 500 ms |

Los m?ximos SQL dejan margen sobre los recuentos observados sin permitir la amplificaci?n original de listados/settings/taxonom?as. Los l?mites de latencia mantienen margen respecto a timeout SQL y presupuesto p?blico, pero la corrida compartida incumple varios; requieren validaci?n humana con carga representativa. Jerarqu?as, galer?as y relaciones m?s amplias deben tener su propio fixture y presupuesto.

Bajo sobrecarga no se promete capacidad a C32: la ?ltima p?gina del primer sitio fall? completamente. Como dise?o futuro puede evaluarse admisi?n por instancia con concurrencia y cola acotadas antes del pool, y respuesta 429/Retry-After cuando se exceda el l?mite. Requiere pruebas de justicia por sitio, recuperaci?n y carga; aqu? no se implementa infraestructura ni se aumentan pool, timeouts o RAM.


Recursos observados en la matriz (muestras, no m?ximos absolutos garantizados):

| M?trica | Antes | Despu?s |
| --- | ---: | ---: |
| Muestras | 1018 | 470 |
| CPU Node acumulada durante fase | 1513,03 s | 821,16 s |
| Working set Node m?ximo | 391,62 MiB | 511,12 MiB |
| Memoria privada Node m?xima | 405,47 MiB | 526,48 MiB |
| CPU PostgreSQL m?xima muestreada | 227,21 % | 264,90 % |
| Memoria PostgreSQL m?xima muestreada | 146,10 MiB | 145,10 MiB |
| Conexiones totales m?ximas, incluidos observadores | 12 | 12 |
| Conexiones SQL activas m?ximas, incluido observador | 9 | 9 |

La CPU de Docker puede superar 100 % al usar varios n?cleos. Los picos entre fases no
son directamente equiparables estad?sticamente: difieren duraci?n y n?mero de muestras,
y hubo pausas largas. La retenci?n limitada por solicitud puede aumentar el working set;
no se cambi? ninguna asignaci?n de RAM. Ver los grupos por endpoint/concurrencia en el JSON.

### Estado del relevo del 30-11-2026

La matriz anterior y evidence-2026-11-27 corresponden a 169dd2d, no a 49eeeb0. Se conservan como evidencia historica de fallos. El relevo verifico el fixture persistido (551 rutas y 221 entradas por sitio), renovo su marcador desechable OID y repitio la equivalencia SQL: 1102 rutas y 309692 pares, identicos. La prueba de presupuesto ahora mide una ultima pagina no vacia: 32 SQL; primera 28, contenido 8, taxonomias 7, settings 36, term 9, declarativos 7. Lint, typecheck, perf tsc, build y unit 95/95 pasaron. Matriz actual pendiente; no implica aceptacion.

