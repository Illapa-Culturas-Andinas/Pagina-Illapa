# Límites arquitectónicos Illapa

1. `apps/web` no importa archivos internos del CMS ni realiza escrituras directas a PostgreSQL.
2. `apps/cms` controla contenido, migraciones, visibilidad, orden de componentes y composición editorial. PostgreSQL y el servidor hacen cumplir autorización, integridad y evidencia. El CMS se ejecuta como `illapa_app`. El esquema y las migraciones usan `illapa_owner`.
3. `apps/api` es dueño de integraciones y lógica comercial cuando se necesiten; no modifica tablas Payload.
4. `apps/web/src/sites` define variantes técnicas de mercado. El CMS administra contenido y configuración editorial por `siteId`. Los cambios de exposición y SEO público requieren autorización explícita.
5. `apps/web/src/templates` y los renderizadores compartidos definen la presentación, los estilos, el responsive, la accesibilidad y el comportamiento. El CMS conserva plantillas editoriales globales vinculadas y datos tipados. El código registra cada tipo de componente y los perfiles de datos.
6. Las excepciones de UI se implementan por composición y variantes aprobadas, evitando condiciones de idioma dispersas.
7. La base Next.js compartida admitirá despliegues separados en el futuro; hoy no existe ese pipeline.
8. REST, Local API, comandos editoriales y PostgreSQL aplican las capacidades efectivas globales o por sitio según la operación. El sitio activo solo estrecha el alcance. La Local API usa `overrideAccess: false` para controles de colección y autorización explícita de servicio en operaciones internas privilegiadas. Las rutas y jobs mantienen pruebas negativas de aislamiento.
9. Integraciones Google/Tripadvisor solo con APIs autorizadas, cuotas, atribución, manejo de errores y consentimiento aplicable.
10. Cambios tecnológicos por PR y CI. La publicación editorial vincula la versión exacta y registra el actor y el modo. La publicación supervisada conserva la aprobación. La publicación directa aplica la autoridad permitida por la política.
11. `illapa.com` permanece intacto. El desarrollo nuevo no implica migración, sustitución de su raíz ni redirecciones.

Leonardo mantiene arquitectura, CMS, PostgreSQL, seguridad y contratos. Royer mantiene Next.js público, componentes, Design System, plantillas, SEO técnico y despliegues frontend.

## Estado del modelo

`main` incorpora la estabilización del [PR #28](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/28), fusionado en `40b3cb18b276d5e63aeeccfdddf9e39711399853`. La candidata `agent/illapa-cms-restructure` continúa en el [PR #29](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/29), en borrador y con base en `main`. Su evaluación requiere evidencia de CI y aceptación funcional sobre el SHA final publicado.

El [ADR-007](../adr/ADR-007-unified-editorial-model.md) define `pages`, categorías por sitio y perfiles versionados. Las colecciones comerciales previas se conservan para compatibilidad y transición. El [ADR-008](../adr/ADR-008-authorization-and-publication.md) define autoridad y publicación. El [ADR-009](../adr/ADR-009-linked-templates-and-composition.md) define plantillas vinculadas, slots estables y propagación en lectura sin reescribir revisiones aprobadas. Los clientes consumen los contratos publicados v1 para compatibilidad y v2 para el modelo unificado. Véase el [MVP del CMS](../content-model/MVP-SPEC.md).
