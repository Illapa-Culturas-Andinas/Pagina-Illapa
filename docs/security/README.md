# Seguridad — tareas obligatorias

TER-9 implementa la base de autorización por sitio y revisión por versión: consultar el [modelo editorial, evidencia y límites](EDITORIAL.md). Las siguientes garantías deben mantenerse al integrar colecciones comerciales; Media y controles operativos aún requieren trabajo propio.

- Modelo deny-by-default por rol y por documento.
- Revisor != autor; aprobación ligada a hash/versión inmutable; cambios posteriores invalidan aprobación.
- Comprobación en Payload REST, Local API, endpoints internos, hooks y trabajos asíncronos.
- Media no público hasta aprobación, validación MIME real, tamaño, metadatos, protección para PDF/SVG y desinfección.
- Backups, secretos, TLS, rate limiting de autenticación y auditoría antes de producción.
- Roles PostgreSQL separados (propietario/migrador, runtime, lectura) y defensas del libro editorial en la base: [frontera de confianza, matriz y runbook](DATABASE_ROLES.md) (TER-34, propuesto).
