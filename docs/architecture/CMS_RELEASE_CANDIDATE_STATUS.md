# CMS Illapa: estado verificable del candidato

Corte: 25/11/2026. Base de trabajo: PR [#26](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/26), rama `agent/illapa-cms-release-candidate`, HEAD inicial auditado `fa526b63861a1cc9d96d4813350f6b2b09add874`. Esta página debe actualizarse cuando cambie el HEAD; no sustituye la evidencia de CI de cada commit. La matriz [histórica](./CMS_CAPABILITIES_AND_GATES.md) conserva el corte del 23/11/2026.

| Capacidad | `main` | Candidato #26 | Gate pendiente |
| --- | --- | --- | --- |
| Sites, membresías, workflow de versión exacta, cinco modelos, rutas editoriales (TER-8/9/10) | Integrado | Conservado | Regresión del HEAD nuevo |
| Media gobernados, retiro, variantes WebP, recuperación local/CI | Pendiente | Implementado | Revisión de seguridad, operación Windows y staging |
| Categorías y etiquetas | Pendiente | Edición, slug y publicación; listado público `slug`/`title` | Política SEO de CategoryPage, jerarquía y DTO |
| Ajustes por sitio | Pendiente | Colección editorial; API pública solo marca, tagline y dos listas de navegación | Contacto, branding e intención SEO públicos explícitos |
| Lectura pública por ruta | Pendiente | Cinco modelos, proyección cerrada, sitio activo permitido y snapshot aprobado | Corrección de enlaces a destinos sin medios y aceptación de Royer |
| Listados públicos | Pendiente | Siete modelos, filtros `category`/`tag`, `page` hasta 100, `limit` hasta 25 | Costo de OFFSET y proyección con carga representativa |
| Imagen pública | Pendiente | GET/HEAD WebP para bloque `governed-image` de Pages; URL ligada a generación aprobada | Prueba PostgreSQL de reordenamiento y política de caché |
| Extensión por código | Pendiente | Registro tipado confiable, workspace y fixture `travel-resources` privado y público de prueba | Límite de SQL/rutas/proyecciones, revisión independiente |
| Extensión administrativa de esquemas | Pendiente | No implementada | ADR, prueba de concepto, seguridad y migraciones |
| Bloques de Pages | Pendiente | `prose`, `selection`, `governed-image` | Catálogo mínimo con Royer; preview estructural |
| OpenAPI, Swagger UI y cliente generado | Pendiente | No implementados | Fuente de verdad, fixtures reales, contrato y CI |
| Política de workflow configurable | Pendiente | Roles y transiciones actuales | ADR, versionado y pruebas de migración de política |
| Docker CMS + PostgreSQL local | Integrado parcialmente | Compose, migraciones y recuperación en CI Linux | Docker Desktop Windows, persistencia y límites operativos |

`main` sigue en `b18cca518e66c4821e3f7a6ad7a9b77e851a0b99` al corte. #26 contiene como ancestros los cambios exclusivos de #24 y #25. Ningún cambio del candidato activa DNS, canonical, hreflang, indexación, WordPress ni frontend de Royer. El fixture `travel-resources` no es una colección productiva.

## Contratos y límites actuales

- El código fuente de la lectura está en `apps/cms/src/public/`; los tipos compartidos y validadores están en `packages/contracts/public-content-v1.ts`, `public-catalog-v1.ts` y `page-blocks-v1.ts`.
- `GET /public/v1/content`, `/listing`, `/settings` y `GET/HEAD /public/v1/image` exigen `siteId` de la allowlist `PUBLIC_READ_SITE_IDS` y sitio activo. Todas las respuestas llevan `Cache-Control: private, no-store, max-age=0` y `X-Robots-Tag: noindex, nofollow`. PDF permanece privado.
- Los términos del catálogo no tienen `parent`, descripción, imagen, orden ni SEO en su DTO. `site-settings` no proyecta contacto, `seoTitle`, `seoDescription` ni `indexIntent`. Tours no proyecta medios ni datos de CTA. Estas ausencias impiden declarar completo el handoff para TER-22/24/26/27.
- La URL de imagen identifica `pathname`, índice de sección y una generación opaca derivada del snapshot aprobado. Un cambio de versión invalida la URL anterior; las retiradas siguen respondiendo 404. El consumidor debe tratarla como efímera y evitar optimizadores o CDN hasta contar con invalidación probada extremo a extremo.
- La paginación actual usa OFFSET y proyecta hasta 25 rutas por página, con una ventana máxima de 100 páginas; settings comprueba hasta 100 enlaces por lista. Falta medir latencia, consultas, concurrencia y límites con datos representativos antes de asignar objetivos operativos.

## Evidencia y decisiones

La revisión independiente registrada en #26 exige cambios; los cinco jobs del HEAD inicial pasaron, pero no acreditan un HEAD posterior. TER-13 sigue `In Progress`, y la aceptación de Royer es un gate humano. TER-37–41 fueron consultadas en Linear con `projectId=null`; la asociación, dependencias y estados necesitan decisión de Leonardo según la autoridad del harness. No se modificaron desde esta documentación.

Prioridad: cerrar enlaces tras retirada, estabilizar DTO/medios y costos, añadir OpenAPI verificado, y después abrir unidades independientes para esquema administrativo, bloques y políticas. Cada unidad nueva requiere PR Draft, pruebas, revisión independiente y CI de su HEAD exacto.
