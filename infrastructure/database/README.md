# PostgreSQL — Illapa

En este primer hito existe una única BD de desarrollo, propiedad exclusiva de Payload.

- Nunca modificar sus tablas desde `apps/web` ni `apps/api`.
- Versionar las migraciones de Payload y probarlas contra backups de staging.
- En una fase comercial futura, el API tendrá un esquema/base propios y credenciales diferentes.
- En producción: usuario con permisos mínimos, conexiones cifradas, backup/restauración ensayados y secreto fuera de Git.
