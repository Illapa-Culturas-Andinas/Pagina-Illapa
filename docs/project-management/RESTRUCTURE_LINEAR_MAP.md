# Trazabilidad de Linear — MVP definitivo del CMS

El mandato del responsable técnico del 5–6 de diciembre de 2026 y [MVP-SPEC](../content-model/MVP-SPEC.md) son el criterio vigente. Las filas conservan la trazabilidad con tareas existentes y no acreditan aprobación ni cierre. Este entorno no dispone de acceso a Linear: no creó tareas duplicadas ni modificó estados.

| Tarea | Ámbito actual | Criterio obsoleto o afectado | Ajuste propuesto |
|---|---|---|---|
| TER-8 | Sitios y aislamiento | El aislamiento se acreditaba por membresía, sin contexto de sitio activo | Añadir: selector de sitio activo validado en servidor; la cookie solo estrecha el alcance; pruebas de denegación REST y Local API entre sitios (Escenario A) |
| TER-9 | Roles y aprobación | Sin cambios de reglas | Añadir criterio: la simplificación de la interfaz no reduce controles; matriz administrador/editor/revisor/publicador/sin membresía sobre Páginas y Categorías (Escenario F) |
| TER-10 | Arquitectura de contenido y rutas | Tours, Destinations, Experiences y Articles como colecciones independientes; `pathname` editable | Sustituir por: Páginas unificadas con perfiles; ruta derivada de categoría principal + slug; análisis de impacto y plan de reubicación aprobado para cambios de categorías publicadas |
| TER-11 | Medios | Solo medios gobernados | Añadir: imágenes externas https de hosts permitidos por sitio, sin descarga en servidor; vídeo YouTube/Vimeo almacenado como proveedor + identificador |
| TER-13 | Contrato público | v1 con discriminante por colección | Mantener v1 congelado mediante proyección de compatibilidad; añadir v2 (ruta, categorías, listados, catálogo de componentes) con OpenAPI y cliente tipado |
| TER-27 | Integración frontend | Plantillas por tipo de colección | Alcance mínimo acordado: ruta catch-all por mercado que lee v2 y renderiza componentes por registro tipado; sin página de código por categoría |
| TER-34 | Seguridad y QA | Suites ligadas a las colecciones actuales | Añadir escenarios Playwright A–G, pruebas negativas de cookie de sitio, ciclos, URLs externas y rutas reservadas |
| TER-37 | Núcleo editorial | Fábrica `editorialCollection` aplicada a cinco tipos | Reorientar a una colección `pages` y `categories`; conservar el comando editorial único |
| TER-38 | Taxonomías | Categorías planas de clasificación | Categorías jerárquicas (máx. 4 niveles) que determinan rutas; landing opcional; retirada explícita sin cascada |
| TER-39 | Componentes reutilizables | Seis bloques limitados a Pages | Catálogo global versionado de 13 componentes, editor con añadir/reordenar/colapsar/eliminar con confirmación |
| TER-40 | Configuración de sitios | Ajustes dispersos en la navegación | Agrupar bajo Configuración › Sitio activo; añadir lista de hosts de imágenes externas permitidos |
| TER-41 | Documentación | Documentos describen el modelo por colección | Actualizar EDITORIAL_MODELS, PAGE_BLOCKS, manual editorial, runbooks de migración; retirar duplicados tras verificar referencias |
| TER-42 | Esquemas declarativos | Sin cambios de responsabilidad | Aclarar que los datos declarativos no sustituyen a los perfiles de contenido; ubicación bajo Configuración › Contenido de apoyo |
| TER-43 | Experiencia editorial estructurada | Espacio editorial por tipo de colección | Editor de páginas, catálogo de componentes, protección de cambios y recuperación ante errores; cuatro módulos y Configuración secundaria |
| TER-44 | Políticas editoriales | Política seleccionada por colección | Selección por (sitio, colección, perfil); migración de políticas existentes al perfil equivalente |
