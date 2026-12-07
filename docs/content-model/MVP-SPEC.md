# MVP definitivo del CMS

Contrato funcional vigente según las decisiones del responsable técnico del 5–6 de diciembre de 2026. No acredita aceptación técnica ni CI: ambos se comprueban sobre el HEAD consolidado del PR #29.

## Módulos y autoridad

- **Usuarios:** cuentas, roles personalizados sobre capacidades del servidor, concesiones globales y membresías por sitio. Solo el administrador global crea cuentas; credenciales modificables por su titular o administrador global, con recuperación, revocación, auditoría y protección del último administrador.
- **Categorías:** jerarquías dinámicas por sitio; la categoría principal determina la ruta. Las relaciones geográficas son auxiliares.
- **Páginas:** colección unificada con perfil y campos especializados o declarativos admitidos, categoría, plantilla y componentes propios. No requiere código para crear categorías, páginas o roles admitidos.
- **Plantillas:** biblioteca global independiente del idioma; gestión, revisión y publicación con capacidades globales separadas.
- **Configuración:** identidad, favicon, header/footer, menús/submenús, contacto, WhatsApp, redes, SEO, medios externos y políticas de cada sitio, con persistencia y consumo por API.

El administrador global accede a todos los sitios sin membresías editoriales. Los demás usuarios dependen de sus concesiones vigentes. El sitio activo solo estrecha autoridad; REST, Local API, comandos y PostgreSQL la verifican. El CMS HTTP usa `illapa_app`; el propietario se limita a trabajos de esquema y migración.

## Contexto y contenido

La selección de sitio es una preferencia del navegador en la cookie `HttpOnly`, `SameSite=Strict`, de 30 días, con `Secure` para origen HTTPS. No es una fila persistente por usuario. Un proveedor de estado ligado a la identidad comparte los selectores de cabecera, cancela solicitudes obsoletas y coordina pestañas. Un formulario con cambios no se descarta sin confirmación.

ES, EN y PT conservan datos independientes. El CMS administra composición editorial, orden, contenido, visibilidad, publicación y configuración. El frontend administra renderizado, estética y estilos. No se introduce canvas, constructor visual ni CSS/JavaScript editable.

## Composición y publicación

`resolveComposition` combina la publicación vigente de la plantilla con la revisión publicada de la página. Los cambios globales aprobados se propagan sin reescribir revisiones individuales. Los datos, identidades, versiones de esquema y visibilidad pertenecen a cada instancia de página.

Se admiten plantillas fijas, flexibles y páginas libres. Los componentes nuevos llegan ocultos. La promoción conserva la instancia original e incorpora estructura sin copiar contenido privado a otros sitios. Una restauración revalida dependencias que vuelven a mostrarse y conserva datos compatibles.

El catálogo tiene tipos, límites, restricciones por perfil y versiones explícitas. Los medios de biblioteca siguen gobernados. Las imágenes externas requieren host permitido por la configuración publicada, HTTPS, alt, licencia y crédito; el CMS no descarga esas URLs.

La publicación supervisada vincula decisiones independientes a una versión exacta. La directa exige administrador global o capacidad explícita y política que la permita, con evidencia de actor y modo, sin revisores ficticios. Los datos declarativos públicos requieren exposición gobernada de la versión y atributos marcados públicos.

## Migración y contratos

La migración reconcilia datos poblados antes del corte, conserva evidencia y publicaciones y compara políticas efectivas, incluidas las implícitas. Una transformación que invalida la aprobación requiere una nueva revisión, sin borrar la histórica. La recuperación reutiliza la línea base original. El rollback rechaza cambios posteriores incompatibles de forma atómica. M5 queda fuera de esta entrega.

v1 conserva compatibilidad. v2 expone rutas, categorías, listados, componentes, composición efectiva, datos públicos de perfil y ajustes, mediante OpenAPI y cliente generado. Ausencia: 404. Integridad o disponibilidad fallida: 503. Los aliases no sirven contenido obsoleto ni amplían acceso.

## Aceptación

Lint, typecheck, build, unitarias, PostgreSQL, REST/Local API, seguridad con `illapa_app`, Playwright, migraciones pobladas/rollback/recuperación, contratos, presupuestos de consultas, revisión independiente y CI remoto deben corresponder al candidato consolidado. Las repeticiones conservan el primer fallo y todos sus artefactos. La instancia de aceptación debe ejecutar ese mismo candidato; no se modifica `main` ni se fusiona automáticamente.
