# TER-10: contexto y validación

Base revisada: `origin/main` en `59d301c28300e0f48cdd00ad8437606ab26323e0`, verificada con fetch al iniciar y antes de preparar el PR. La rama local main no se modificó. Se consultaron mediante GitHub autenticado los PR fusionados #4 (Sites), #6 (TER-9), #7 (Docker local) y #8 (propuesta SEO), además de código, migraciones, pruebas, workflows y documentación del repositorio. Las afirmaciones históricas se contrastaron con la configuración real.

**Contexto externo pendiente:** no se pudo leer ni actualizar Linear: la integración no está conectada y la sesión de navegador no permitió leer el contenido. No se atribuyen estados ni responsables verificados a TER-10, TER-8, TER-9, TER-16, TER-13, TER-11, TER-12, TER-22, TER-23, TER-24, TER-26, TER-27, TER-29 o TER-34. Las responsabilidades usadas son las indicadas en el encargo y la documentación del repositorio. Antes de cerrar TER-10 deben contrastarse esos tickets y enlazarse el PR/resultados; no se declara ese paso resuelto.

## Validación reproducible

Node 24.22.1, pnpm 11.28.11, Payload 3.93.0 y PostgreSQL 17-alpine. Se usa un contenedor/base TER-10 creado para pruebas, sin conexiones a producción, WordPress ni DNS. No se usan mocks para permisos, unicidad o concurrencia. La inyección puntual de un fallo de Payload después de modificar el registro comprueba rollback de la transacción real.

| Área | Comprobación |
| --- | --- |
| Herramientas | Install frozen, lint, typecheck, build y 17 tests del monorepo |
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
- El editor de texto del panel crea párrafos Lexical; no incluye toda la barra de herramientas. El subconjunto permitido excluye HTML, estilos arbitrarios, uploads y enlaces embebidos; los enlaces internos usan relaciones.
- Se preservan contención del guard global e historial sin poda de TER-9. Medir rendimiento/retención antes de producción.

El PR permanece en borrador para revisión. No hay merge automático ni declaración de TER-10 Done.
