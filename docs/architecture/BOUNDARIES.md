# Límites arquitectónicos Illapa

1. `apps/web` no importa archivos internos del CMS ni realiza escrituras directas a PostgreSQL.
2. `apps/cms` es dueño de sus datos y migraciones. `Sites` tiene acceso administrativo estricto. TER-8/9/10 integran membresías y permisos por sitio, revisión editorial independiente y publicación de snapshots exactos; TER-11 (medios) sigue en PR #10 y TER-13 (API pública) está pendiente.
3. `apps/api` es dueño de integraciones y lógica comercial cuando se necesiten; no modifica tablas Payload.
4. `src/sites` define variantes técnicas; el contenido real y SEO pertenecen al CMS.
5. `src/templates` define estructuras reutilizables. No duplicar tours/blogs/destinos/categorías por idioma.
6. Las excepciones de UI se implementan por composición y variantes aprobadas, evitando condiciones de idioma dispersas.
7. La base Next.js compartida admitirá despliegues separados en el futuro; hoy no existe ese pipeline.
8. El aislamiento editorial por sitio ya se implementó para las cinco colecciones de TER-10 y se prueba por REST y Local API. Las nuevas rutas/jobs deben mantener pruebas negativas y control de membresía en cada acceso. La Local API usa `overrideAccess: false` para controles de colección y autorización de servicio explícita en operaciones internas que requieren privilegios.
9. Integraciones Google/Tripadvisor solo con APIs autorizadas, cuotas, atribución, manejo de errores y consentimiento aplicable.
10. Cambios tecnológicos por PR/CI. Cambios editoriales por aprobación vinculada a versión exacta.
11. `illapa.com` permanece intacto. El desarrollo nuevo no implica migración, sustitución de su raíz ni redirecciones.

Leonardo mantiene arquitectura, CMS, PostgreSQL, seguridad y contratos. Royer mantiene Next.js público, componentes, Design System, plantillas, SEO técnico y despliegues frontend.

Estado y matriz de roles/contratos pendientes: [CMS capabilities y gates](./CMS_CAPABILITIES_AND_GATES.md). No confundir módulos integrados con el PR #10.
