# Límites arquitectónicos

1. `web` no importa archivos desde `cms/src`, no accede directamente a PostgreSQL y no guarda credenciales de proveedores.
2. `cms` es dueño de sus colecciones, autenticación editorial y migraciones. Nunca se publica contenido no aprobado.
3. `api` contiene integraciones y lógica comercial futura; no modifica tablas de Payload.
4. `contracts` contendrá contratos versionados de transporte, no clases ORM ni código de framework.
5. Google/Tripadvisor se usarán únicamente mediante sus APIs autorizadas con límites, atribución y almacenamiento según contrato.
6. El contenido por país/idioma es editorial y reside en el CMS; la traducción de interfaz puede vivir en `web/src/i18n/locales`.
7. Toda modificación de código pasa por PR + CI; publicación editorial requiere un flujo de aprobación independiente.
8. El CMS de este PR es solamente un bootstrap privado. No se invita a usuarios editores antes de implementar roles y aprobación.
