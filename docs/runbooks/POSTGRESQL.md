# PostgreSQL 17: preflight, transición y recuperación

TER-8 permanece en revisión técnica. Mantener PostgreSQL 17, Node 24.22.1, pnpm 11.28.11 y el lockfile. Usar credenciales operativas restringidas; el rol que aplica DDL no debe exponerse al frontend.

## Preflight de lectura

1. Confirmar host, puerto y nombre de DATABASE_URL sin imprimir contraseñas. Detener escritores durante el respaldo/corte. Inventariar la versión PostgreSQL, tamaño, extensiones, tablas, enum, índices y migraciones aplicadas. Conservar también archivos de Media, configuración y secretos de cifrado por canal seguro.
2. Hacer un respaldo consistente `pg_dump --format=custom --file=before.dump --dbname="$DATABASE_URL"` usando pg_dump 17 y almacenamiento restringido. Guardar un dump de esquema `pg_dump --schema-only`. Nunca dar por válido un backup hasta restaurarlo en otra base vacía y comprobar filas, relaciones, sesiones y datos de aplicación.
3. Ejecutar `pnpm --filter @illapa/cms db:preflight`. No escribe datos ni adopta esquemas: clasifica vacío, esquema con migración inicial registrada o esquema previo no registrado. Un registro de migración no demuestra equivalencia: revisar también `payload migrate:status` y diff del esquema restaurado. Desviaciones requieren revisión y migración aditiva específica.
4. Una base vacía admite `pnpm --filter @illapa/cms migrate`. Una base que ya aplicó la inicial recibe la migración adicional de autoridad y default global, después de ensayarla en el clon. Conservar los códigos geográficos existentes: no convertir US en global sin conocer su intención.

## Esquema previo creado por desarrollo/bootstrap, sin historial reconocido

El preflight falla y la migración inicial rechaza tablas existentes antes del DDL. No usar down/reset/fresh, no activar schema push, no insertar registros ficticios en payload_migrations y no borrar la base para hacer pasar la migración.

Conservar la base original intacta y crear otra base PostgreSQL 17. Restaurar el respaldo en un clon de investigación. Comparar su esquema contra una base nueva migrada, inventariar datos y preparar un mapeo revisado con migraciones aditivas/ETL específico para ese esquema. Preservar IDs, hashes/credenciales, relaciones, locales y archivos; no exportar contraseñas en texto plano. Los roles deben auditarse: una cuenta creada mediante el bootstrap anterior pudo ser apropiada. Rotar credenciales y cerrar sesiones en el corte. No hay adopción automática ni un ETL universal en este PR.

Ensayar el mapeo sobre copias, comparar recuentos y contenido, probar login/permisos y restauración, y obtener revisión técnica del mapeo antes de ejecutarlo. Cambiar DATABASE_URL a la nueva base solo después de validar; conservar la original y el respaldo para volver a la configuración anterior. Ninguna base previa necesita ser destruida. Si no hay un mapeo validado, detener la transición conservando la instalación actual.

## Recuperación y riesgos de down

La migración inicial down borra usuarios, sesiones, Media, locales, Sites, preferencias, locks y tipos: es destructiva y no constituye un rollback operativo. El down adicional retira garantías de seguridad. Ambos exigen `ILLAPA_ALLOW_DESTRUCTIVE_DOWN=disposable-only`, exclusivamente para ensayos en una base identificada como desechable. Nunca definir esa variable en producción. No ejecutar migrate:reset, migrate:fresh o migrate:refresh para recuperar datos.

Recuperación operativa: detener escritores; crear una base nueva vacía; ejecutar `pg_restore --exit-on-error --no-owner --no-privileges --dbname="$RECOVERY_DATABASE_URL" before.dump`; restaurar archivos/configuración compatibles; comparar datos y esquema; probar autenticación, roles, Sites y sesiones. Elegir el release compatible con las migraciones restauradas y cambiar la conexión tras validar. Retener original y backup. El rollback de código debe respetar el esquema; preferir correcciones aditivas a down.

CI usa un servicio PostgreSQL 17 desechable. Después de REST/Local API hace dump/restore a un clon, comprueba datos, rechaza down sin opt-in, revierte ambas migraciones con opt-in solo en ese clon, reaplica up y restaura el dump en otra base vacía. Compara el dump de datos restaurado y conserva el original. También verifica que un esquema previo no registrado falle preflight/up sin perder una fila testigo. Este ensayo no certifica un esquema legado desconocido ni una recuperación de archivos de Media de producción.
