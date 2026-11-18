# ADR-002 — Misma base Next.js, mercados configurables y despliegues independientes

**Estado: propuesto, pendiente de aprobación arquitectónica.**

## Contexto
Christian indicó que blogs, tours, destinos y categorías deben compartir estructura. Las portadas y ciertas páginas puntuales pueden variar, con cambios sutiles.
Illapa empezará por inglés. `andeancultures.com` e `illapaandeancultures.com` son candidatos sin aprobación ni verificación.

## Decisión candidata
- Un repositorio Illapa y una única base Next.js (`apps/web`).
- Plantillas y componentes comunes en `src/templates` y `src/components`.
- Configuración técnica por mercado en `src/sites/english`, `spanish`, `portuguese`; los códigos de idioma siguen siendo `en`, `es`, `pt`.
- Un Payload central exclusivo de Illapa; la separación de contenido y permisos por sitio requiere implementación y pruebas posteriores.
- Despliegues y rollback independientes de cada mercado cuando exista infraestructura operativa.
- La elección de dominio, canonicals y redirecciones corresponde a decisiones SEO independientes.

## Alternativas
1. Un solo despliegue para todos los dominios: menos operación, pero fallo y rollback compartidos.
2. Clonar el proyecto por idioma: favorece divergencia y duplicación de cambios.
3. Aplicaciones distintas por mercado: solo si se demuestra una divergencia funcional significativa.

## Costos y riesgos
- Pruebas y coordinación de versiones por cada despliegue.
- Dependencia compartida de CMS/PostgreSQL, que requiere caché y pruebas de fallos.
- El sitio nuevo se crea desde cero. La web actual es referencia de investigación; ninguna URL antigua se reemplaza automáticamente.
- Un mercado no debe leer borradores ni documentos privados de otro.

## Alcance actual
Actualmente la plataforma incluye la estructura de carpetas, el registro de mercados y una portada con variante compartida, integrados mediante el PR #2. TER-8 desarrolla Sites y autorización en el PR #4 independiente, todavía en revisión técnica y sin despliegue a producción.
No activa multi-tenancy real, producción, permisos, contratos HTTP, ni rutas por host.

## Criterios para implementación posterior
Sites y autorización probados en Payload; contrato versionado de contenido publicado; `SITE_ID` y Host validados en servidor; despliegues por sitio; E2E y SEO; rollback probado.
