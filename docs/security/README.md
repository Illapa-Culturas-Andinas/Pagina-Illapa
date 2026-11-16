# Seguridad — tareas obligatorias

- Modelo deny-by-default por rol y por documento.
- Revisor != autor; aprobación ligada a hash/versión inmutable; cambios posteriores invalidan aprobación.
- Comprobación en Payload REST, Local API, endpoints internos, hooks y trabajos asíncronos.
- Media no público hasta aprobación, validación MIME real, tamaño, metadatos, protección para PDF/SVG y desinfección.
- Backups, secretos, TLS, rate limiting de autenticación y auditoría antes de producción.
