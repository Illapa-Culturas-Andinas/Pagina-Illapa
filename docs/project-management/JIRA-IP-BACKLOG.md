# Archivo histórico de planificación Jira IP — Illapa Culturas Andinas

> Archivo histórico, no fuente operativa de estado. El seguimiento actual está en [Linear](https://linear.app/terandes/project/illapa-pagina-2c78b2371ac8). Consultar TER-35, TER-8, TER-9, TER-10 y TER-13 allí. Los estados y dependencias siguientes pueden estar desactualizados.

**Origen:** decisiones de Christian sobre plantilla común para blogs, tours, destinos y categorías; portadas y excepciones configurables; despliegues independientes por mercado; CMS Payload central de Illapa. Proyecto GitHub: https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa

**Estado de sincronización con Jira:** PENDIENTE. Esta lista es una preparación trazable, **no** afirma que los tickets existan en Jira. No generar claves IP inventadas. Revisar duplicados del proyecto IP antes de crear cada ticket.

**Convención:** estado «hecho técnicamente» = evidencia de merge y CI, no equivale a funcionalidad lista para producción. Sin responsables/fechas inventados.

## Trabajo de plataforma y arquitectura

### A01 — [DONE - técnico] Inicializar monorepositorio pnpm con Next.js, Payload CMS, NestJS y PostgreSQL
- Tipo propuesto: Task. Prioridad: Alta. Etiquetas: illapa, bootstrap, arquitectura, ci.
- Aceptación: monorepo reproducible, dependencias bloqueadas, tres apps compilan, pruebas base pasan; ningún despliegue a illapa.com.
- Evidencia: PR #1 https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/1 ; CI https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/actions/runs/43801824659
- No incluye todavía seguridad editorial ni funcionalidades de negocio.

### A02 — [DONE - técnico, verificar integración] Reorganizar carpetas con nombres completos de mercados y plantillas comunes
- Tipo propuesto: Task. Prioridad: Alta. Etiquetas: illapa, frontend, arquitectura, mercados.
- Aceptación: rutas de código en `sites/english`, `sites/spanish`, `sites/portuguese`; `i18n/locales/english`, `spanish`, `portuguese`; docs y deployment con nombres completos; rutas públicas `/es/`, `/pt/` intactas; tests, typecheck y build verdes.
- Evidencia: PR #2 https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/2
- No confundir carpetas con despliegues por mercado ya operativos.

### A03 — [TODO] Aprobar ADR-002 y alcance comercial del dominio inglés
- Tipo propuesto: Task. Prioridad: Alta. Etiquetas: arquitectura, decision, seo, english.
- Aceptación: revisión de gerencia/Marketing/TI; confirmar qué variaciones de home se permiten, qué mercados compartirán plantillas, dominio elegido y quién decide canonicals/redirects.
- Dependencia: A02.

## CMS, contenido y permisos

### C01 — [TODO] Implementar colección Sites y aislamiento de mercado en Payload
- Tipo propuesto: Story. Prioridad: Máxima. Etiquetas: cms, seguridad, multisitio.
- Aceptación: IDs de sitio separados del idioma; dominios verificados; filtros por siteId; permisos de lectura/escritura por sitio y pruebas REST/Local API de acceso denegado.
- Dependencia: A03.

### C02 — [TODO] Implementar roles y aprobación editorial vinculada a versión
- Tipo propuesto: Story. Prioridad: Máxima. Etiquetas: cms, rbac, workflow, seguridad.
- Aceptación: redactores no publican; revisor diferente al autor; edición posterior invalida aprobación; auditoría de decisión; pruebas de intento de bypass.
- Dependencia: C01.

### C03 — [TODO] Diseñar colecciones Pages, Articles, Tours, Destinations y Categories
- Tipo propuesto: Story. Prioridad: Alta. Etiquetas: cms, contenido, modelado.
- Aceptación: schema sin heredar desorden Oxygen/ACF; contenido y SEO propios por mercado; relaciones normalizadas; migraciones versionadas; ejemplos revisados con Marketing.
- Dependencia: C01.

### C04 — [TODO] Definir y probar gobernanza de medios (imagen, PDF y metadatos)
- Tipo propuesto: Story. Prioridad: Alta. Etiquetas: cms, medios, seguridad, rendimiento.
- Aceptación: formatos y tamaños permitidos, análisis tipo real, titularidad/licencia, alt por mercado, optimización responsive, publicación aprobada y almacenamiento seguro.
- Dependencias: C01, C02.

## Frontend inglés y plantillas compartidas

### F01 — [TODO] Implementar componentes y plantillas reutilizables de Blog, Tour, Destination y Category
- Tipo propuesto: Story. Prioridad: Alta. Etiquetas: frontend, templates, design-system.
- Aceptación: componentes probados y documentados; variantes sin copiar archivos por idioma; página de muestra de cada tipo; datos accesibles mediante contrato.
- Dependencia: C03. La carpeta y una home demo existen, pero las plantillas comerciales aún no.

### F02 — [TODO] Implementar contrato de lectura de contenido publicado y caché por sitio
- Tipo propuesto: Story. Prioridad: Alta. Etiquetas: frontend, api, cms, seguridad.
- Aceptación: solo contenido publicado y aprobado del sitio pedido; versión contractual; fallback ante fallo del CMS; validación de URLs, host y pruebas de aislamiento.
- Dependencias: C01, C02, C03.

### F03 — [TODO] Implementar SITE_ID, aislamiento de Host y despliegues independientes del mismo código
- Tipo propuesto: Story. Prioridad: Alta. Etiquetas: devops, multisitio, ci-cd.
- Aceptación: staging EN y un segundo sitio de prueba con releases, secretos, configuración, smoke tests y rollback propios; un despliegue no publica involuntariamente otro mercado.
- Dependencias: F02 y A03.

### F04 — [TODO] Desarrollar web inglesa de Illapa con contenido y funnel de consultas validados
- Tipo propuesto: Story. Prioridad: Alta. Etiquetas: english, ux, contenido, conversion.
- Aceptación: home específica, fichas de tour y guías seleccionadas, CTA y formulario funcionando E2E; editor autorizado publica a ese sitio sin tocar otros.
- Dependencias: F01, F02, C04.

## SEO, lanzamiento y operaciones

### S01 — [TODO] Auditar dominio inglés y preparar mapa SEO URL a URL
- Tipo propuesto: Task. Prioridad: Máxima. Etiquetas: seo, english, dominio.
- Aceptación: comparar candidatos `andeancultures.com` e `illapaandeancultures.com`, propiedad/marca e historial; baseline GSC por idioma, mapa de redirecciones, canonicals y hreflang únicamente entre equivalentes.
- Riesgo: `illapa.com/` sirve inglés en la actualidad; no desplazar simultáneamente su raíz a español sin decisión SEO explícita.

### S02 — [TODO] Preparar pruebas funcionales, Core Web Vitals, carga, seguridad y recuperación
- Tipo propuesto: Task. Prioridad: Alta. Etiquetas: qa, seguridad, performance, observabilidad.
- Aceptación: E2E, auditoría SEO, LCP/INP/CLS, carga con caché fría/caliente, monitorización, backups PostgreSQL restaurados y rollback probado.
- Dependencias: F03 y F04.

### S03 — [TODO] Aprobar lanzamiento inglés y seguimiento postpublicación
- Tipo propuesto: Task. Prioridad: Alta. Etiquetas: release, seo, english.
- Aceptación: checklist firmado por responsables, 301 por URL donde aplique, Search Console y monitoreo activados, soporte y vuelta atrás documentados, métricas de leads por sitio.
- Dependencias: S01, S02.

## Integraciones futuras (no bloquean la primera estructura)

### I01 — [BACKLOG] Evaluar APIs oficiales de Google y Tripadvisor para reseñas
- Tipo propuesto: Task. Prioridad: Media. Etiquetas: api, integraciones, legal.
- Aceptación: APIs disponibles, atribución, términos comerciales, cuotas, costos, políticas de almacenamiento, ID de ubicación y estrategia de caché. No implementar scraping ni publicar reseñas ficticias.
- Dependencia: necesidad comercial confirmada.

## Reglas para Jira
1. Buscar duplicados en proyecto IP antes de crear.
2. Registrar evidencia en cada ticket y respetar estado real, no adelantar "Done".
3. No asignar responsables ni estimaciones sin autorización.
4. Enlazar tickets dependientes y registrar criterios verificables.
5. Sincronizar este backlog con Jira **solo cuando el conector Atlassian funcione**.
