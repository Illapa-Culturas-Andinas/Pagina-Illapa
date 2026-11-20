# TER-10: contexto y validación

Base revisada: `origin/main` en `59d301c28300e0f48cdd00ad8437606ab26323e0`, verificada con fetch al iniciar y antes de preparar el PR. La rama local main no se modificó. Se consultaron mediante GitHub autenticado los PR fusionados #4 (Sites), #6 (TER-9), #7 (Docker local) y #8 (propuesta SEO), además de código, migraciones, pruebas, workflows y documentación del repositorio. Las afirmaciones históricas se contrastaron con la configuración real.

**Contexto externo pendiente:** no se pudo leer ni actualizar Linear: la integración no está conectada y la sesión de navegador no permitió leer el contenido. No se atribuyen estados ni responsables verificados a TER-10, TER-8, TER-9, TER-16, TER-13, TER-11, TER-12, TER-22, TER-23, TER-24, TER-26, TER-27, TER-29 o TER-34. Las responsabilidades usadas son las indicadas en el encargo y la documentación del repositorio. Antes de cerrar TER-10 deben contrastarse esos tickets y enlazarse el PR/resultados; no se declara ese paso resuelto.

## Validación reproducible

Node 24.22.1, pnpm 11.28.11, Payload 3.93.0 y PostgreSQL 17-alpine. Se usa un contenedor/base TER-10 creado para pruebas, sin conexiones a producción, WordPress ni DNS. No se usan mocks para permisos, unicidad o concurrencia. La inyección puntual de un fallo de Payload después de modificar el registro comprueba rollback de la transacción real.

| Área | Comprobación |
| --- | --- |
| Herramientas | Install frozen, lint, typecheck, build y 22 tests del monorepo |
| Modelos | Los cinco tipos, contenido Lexical/arrays/bloques/SEO, referencias y publicación real |
| Rutas | Normalización, técnicas/malformadas, colisión entre tipos, sitios distintos, raíz, carrera de reserva y contención de clave PostgreSQL desde conexiones independientes |
| Aprobación | Cambios de itinerario, FAQ, relaciones y pathname cambian revisión; ID nativo/huella exacta; manipulación SQL de fila anidada tras aprobación rechazada |
| Aislamiento | Referencias extranjeras, row IDs del cliente descartados, recurso/usuario sin permisos, APIs nativas/restore/delete bloqueados |
| Publicación | Snapshot público conservado durante borrador, cambio de ruta revisado, historial inmutable, publicación doble y rollback inyectado |
| Lectura interna | Resolver privado con control de sitio, ruta vieja sin alias, breadcrumbs y jerarquía geográfica publicada |
| Panel | Login por rol, tour con itinerario/FAQ y relaciones, página/hub, revisión independiente, publicación, cambio de URL, errores recuperables e historial; capturas reales Chromium |
| Regresiones | CI conserva TER-8 REST/Local API/recuperación y TER-9 permisos/revocación concurrente/ciclo de vida/auditoría |
| Migraciones | Dos nuevas migraciones aditivas, push:false y down restringido; CI agrega recuperación de rutas pobladas y down/up únicamente en clon atestiguado |
| Docker local | Imagen desarrolladora construida con lockfile, /admin HTTP 200 y datos conservados al reiniciar CMS; no es una imagen de producción |

El PR y sus checks son la evidencia del HEAD concreto. El workflow `content-integration` conserva reportes/capturas en `ter10-editorial-panel-evidence` durante siete días. Una prueba definida en el repositorio no debe declararse ejecutada hasta que pase; los resultados locales y de CI se registran en el PR.

## Límites deliberados y revisión necesaria

- TER-11: autorización binaria de medios, variantes y entrega de archivos. Los campos actuales conservan evidencia documental para revisión humana, sin certificar licencias ni exponer archivos de otro sitio.
- TER-13/27: contrato público definitivo, caché/retirada y plantillas frontend. No se cambia `apps/web` ni se ofrece una API pública paralela.
- TER-16/Marketing: aprobación comercial de arquitectura, oferta, intención, mercado y dominio.
- TER-29: canonicals absolutos, hreflang real, sitemap y redirecciones activas. El CMS solo registra propuestas y conserva URLs anteriores.
- El panel usa los plugins/nodos oficiales de Lexical mediante un adaptador TER-9 acotado: H2/H3, listas, cita, formato y links internos por identidad. Excluye HTML, estilos arbitrarios, uploads y URLs inline externas; no es una plantilla frontend pública.
- `beforeunload` depende del navegador y no recupera contenido tras cierre forzado; no se implementa autosave persistente.
- Se preservan contención del guard global e historial sin poda de TER-9. Medir rendimiento/retención antes de producción.

El PR permanece en borrador para revisión. No hay merge automático ni declaración de TER-10 Done.


## Auditoría de seguimiento: 20 de noviembre de 2026

Se leyeron todos los comentarios del PR #9 (incluida la auditoría `7029280071`), sin reviews ni comentarios inline adicionales. HEAD inicial/remoto: `81e2ee7751801be50fcfe6d75b4d1f8dbd03d376`. La reproducción inicial ejecutada contra las funciones originales demostró que editar un heading producía un paragraph. La regresión definitiva comprueba el árbol real en Payload/PostgreSQL y Chromium, sin basarse en buscar texto en el fuente.

Se agregan `audit-regressions.test.mjs`, fixture estructurado, aserciones REST/Local API de equivalencia home/raíz y links inline, restauración histórica deliberada, manipulación SQL de referencias y revocación del revisor. Chromium verifica el recorrido estructurado completo y los casos A-F, búsqueda de relaciones, Atrás/recarga, doble clic, guardar y continuar, fallo de refresh posterior al commit y home por sitio. El reporte del PR y sus jobs identifican el HEAD ejecutado; no deben reutilizarse los checks del HEAD inicial como evidencia del cierre.

El entorno Windows tenía Node 24.21.0; se instaló Node 24.22.1 en una carpeta temporal sin cambiar las versiones exigidas ni el lockfile. PostgreSQL 17 se ejecuta en contenedores creados exclusivamente para el ensayo. La copia temporal de TER-9 usa su fixture y webpack porque Turbopack rechaza el junction a node_modules fuera de su raíz; el build principal y CI usan Turbopack. Los logs de servidores de ensayo se capturan en UTF-8 para que las aserciones de redacción lean sus bytes reales.


Resultados locales de seguimiento: instalacion congelada, lint sin warnings, typecheck, build global y 22 tests unitarios aprobados. `test:content` usa PostgreSQL 17.12 y servidor REST real; `test:panel` termino con **6/6 recorridos Chromium aprobados**. TER-8 y TER-9 REST/Local API, concurrencia/revocaciones y los tres procedimientos de recuperacion pasaron. Docker: imagen construida, migracion limpia, `/admin` HTTP 200 y cinco migraciones conservadas tras reiniciar. No hay migracion nueva ni cambio de lockfile.

Los ensayos intermedios detectaron codificacion de etiquetas al escribir desde PowerShell, un selector de prueba Dashboard sin nombre accesible y la espera de `load` despues de cancelar `beforeunload`; se corrigieron y se repitieron las aserciones, sin retirar casos. Una primera recuperacion coincidio con escrituras Chromium y detecto que cambiaba el origen; se repitio sobre origen estable y paso con igualdad de snapshots. Los dumps completos se restauraron sin deshabilitar triggers; las advertencias del dump solo-de-datos afectan al calculo de huella, no al formato de recuperacion.
