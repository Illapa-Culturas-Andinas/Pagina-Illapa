# CMS Illapa: estado del candidato

Corte: 30/11/2026. Candidatos: [PR #26](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/26) (CMS consolidado y API de consultas, `5bf8c48`) y [PR #27](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/27), apilado sobre #26. Consulte el HEAD y los checks antes de usar esta página como evidencia. Ninguno está fusionado a `main` ni desplegado.

**Recomendación vigente: no fusionar.** El hallazgo de seguridad P1 de identidad tiene una corrección propuesta (`agent/illapa-ter34-identity-authority`) sin revisión independiente ni decisión humana, y no existe CI remoto sobre el HEAD.

**CI remoto:** GitHub Actions no inicia trabajos por facturación o límite de gasto de la organización. El último HEAD de #27 verificado por CI es `91f014a`; el de #26, `5bf8c48`. Lo posterior solo tiene evidencia local en Windows.

Alcance: plataforma code-first. Next.js (`apps/web`) decide composición, plantillas y CSS; el CMS gestiona datos, contenido, medios y flujo editorial. No hay constructor visual ni vista previa de página.

## Entregado en los candidatos

| Tarea | Capacidad | Límite principal |
| --- | --- | --- |
| TER-8–11, 37–39 | Sitios, membresías, aprobación de versión exacta, rutas, medios gobernados, taxonomías, extensiones por código y bloques semánticos | Candidato; sin merge |
| TER-13 | OpenAPI 3.1 (contrato 1.1.1), cliente generado y lectura pública cerrada | Sin aceptación de Royer; decisiones del [inventario](../content-model/ROYER_CONTRACT_INVENTORY.md) |
| TER-32 | Captura de consultas en `apps/api`, deshabilitada por defecto, con outbox | Sin destino de Ventas, privacidad, retención ni antiabuso aprobados; un solo rol de base; basta completar el entorno para activarla |
| TER-33 | Respaldo, verificación y restauración desechable; la clave de atestación no viaja en el respaldo | Sin staging, TLS, programación, alertas, cifrado ni RPO/RTO |
| TER-34 | Roles PostgreSQL propietario, ejecución y lectura; atestación de decisiones; último administrador; pruebas negativas SQL, REST y Local API; presupuestos de consultas | **P1 con corrección propuesta, sin validar** (abajo); varios jobs aún usan superusuario |
| TER-36 | Compose local con roles separados | Verificación local desechable; sin alta de administrador ni recarga en caliente |
| TER-42 | Tipos y registros declarativos con exposición por campo, flujo, retirada, archivo y lectura pública | [ADR-004](../adr/ADR-004-declarative-content.md) propuesto |
| TER-43 | [Diagnóstico editorial de borradores](../content-model/DRAFT_DIAGNOSTICS.md): campos, referencias, medios, rutas, versión y estado | Solo Pages; no representa la presentación pública |
| TER-44 | Políticas versionadas por sitio y modelo, delegación auditada | [ADR-006](../adr/ADR-006-editorial-policies.md) propuesto; sin break-glass; el panel no muestra el quórum |

## Bloqueos y pendientes

1. **Seguridad P1.** Quien disponga solo de la credencial `illapa_app` podía crear cuentas y membresías por SQL, publicar a través del CMS y leerlo anónimamente (reproducido por revisión independiente). Corrección propuesta: atestación de identidad en PostgreSQL (`20261202_120000_identity_attestation`) y prueba de extremo a extremo en `test:security`; ver [roles y frontera de confianza](../security/DATABASE_ROLES.md). Pendiente de revisión independiente, CI remoto y decisión humana. Límite residual: la credencial runtime aún lee hashes de contraseña.
2. **CI remoto** no ejecutado sobre el HEAD.
3. **Rendimiento:** mejora medida y presupuestos [propuestos](../runbooks/PUBLIC_READ_PERFORMANCE.md), sin aceptación; 503 bajo sobrecarga; sin límite de tasa.
4. Los jobs `verify`, `content-integration`, `editorial-integration` y `composed-policy-integration` se ejecutan como superusuario.
5. Aceptación de Royer y decisiones comerciales, SEO y legales. No se suponen dominios, precios, disponibilidad, destinos de Ventas, consentimiento ni equivalencias de idioma.
6. ADR-004, ADR-005 y ADR-006 siguen propuestos.
7. `apps/web` es de Royer y no forma parte de estos cambios.

## Gates de entrega

Cada HEAD final requiere typecheck, lint, build, pruebas unitarias, integración REST y Local API sobre PostgreSQL real, Playwright, migración y actualización, respaldo y restauración, arranque Docker, validación OpenAPI, revisión independiente y CI exacto. Linear no se cierra sin esos resultados y aceptación funcional. Leonardo y ChatGPT gobiernan el merge; los PR permanecen Draft.
