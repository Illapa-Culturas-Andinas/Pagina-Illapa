# CMS Illapa: estado del candidato

Corte: 26/11/2026. Candidatos: [PR #26](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/26) para el CMS consolidado y la API de consultas, y [PR #27](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/27), apilado sobre #26, para contrato público, vista previa, políticas editoriales, publicación declarativa y operación. Consulte el HEAD y los checks de ambos antes de usar esta página como evidencia. Ninguno está fusionado a `main`.

**CI remoto:** GitHub Actions dejó de iniciar trabajos por facturación o límite de gasto de la organización durante esta jornada. El último HEAD de #27 verificado por CI es `91f014a`; el de #26 es `5bf8c48`. Los cambios posteriores solo tienen evidencia local en Windows y requieren CI antes de aceptarse.

## Entregado en los candidatos

| Tarea | Capacidad | Límite principal |
| --- | --- | --- |
| TER-8–11, 37–39 | Sitios, membresías, aprobación de versión exacta, rutas, medios gobernados, taxonomías, extensiones por código | Candidato; sin merge |
| TER-13 | OpenAPI 3.1, cliente generado, medios por contenido, CTA de Tour, hijos de destino, hubs, datos de términos, bloques `hero`/`cta`/`gallery`, marca por mercado | Sin aceptación de Royer; decisiones D1–D7 del [inventario](../content-model/ROYER_CONTRACT_INVENTORY.md) |
| TER-32 | Captura de consultas en `apps/api`, deshabilitada por defecto, con outbox | Sin destino de Ventas, consentimiento, retención ni prueba con el formulario de TER-28 |
| TER-33 | Respaldo, verificación y restauración a destino desechable; comprobación de versión de esquema | Sin staging, TLS, programación, alertas, cifrado, RPO/RTO |
| TER-36 | Compose local verificado en Docker Desktop Windows sobre `0d0ac5e` | No se ejercitaron alta de administrador, recarga en caliente ni restauración en esa corrida |
| TER-42 | Tipos y registros declarativos con exposición explícita por campo, flujo editorial, retirada, archivo y lectura pública | Ver decisiones pendientes de [ADR-004](../adr/ADR-004-declarative-content.md); quien tenga escritura SQL puede insertar eventos |
| TER-43 | Vista previa estructural autenticada por sitio y mejoras de accesibilidad | No reproduce la plantilla Next.js |
| TER-44 | Políticas versionadas por sitio y modelo, delegación auditada | [ADR-006](../adr/ADR-006-editorial-policies.md) propuesto; sin break-glass; el panel no muestra el quórum |

## Pendiente

- Aceptación funcional de Royer y decisiones comerciales, SEO y legales. No se suponen dominios, precios, disponibilidad ni equivalencias de idioma.
- Rendimiento: las [mediciones locales](../runbooks/PUBLIC_READ_PERFORMANCE.md) muestran 109–119 consultas por listado y 132 por ajustes, con respuestas 503 a concurrencia 32. Son anteriores a los campos añadidos hoy, no cubren la lectura declarativa y el servicio no limita la tasa.
- TER-34: cubrir por REST y panel las delegaciones de políticas, el delegado sin membresías, el usuario bloqueado en medios y espacio editorial, el administrador sin membresía y el SQL directo sobre medios y membresías. El bloqueo del último administrador no está impedido en la base (anterior a estos candidatos).
- TER-40 y TER-41: cierre funcional y revisión documental. `CMS_CAPABILITIES_AND_GATES.md` es histórico.
- `apps/web` es de Royer y no forma parte de estos cambios.

## Gates de entrega

Cada HEAD final requiere typecheck, lint, build, pruebas unitarias, integración REST y Local API sobre PostgreSQL real, Playwright, validación OpenAPI, revisión independiente y CI exacto. Linear no se cierra sin esos resultados y aceptación funcional. Leonardo y ChatGPT gobiernan el merge; los PR permanecen Draft.
