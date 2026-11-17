# ADR-002 — Misma base Next.js, mercados configurables y despliegues independientes

**Estado: propuesto, pendiente de aprobación arquitectónica.**

## Contexto
Christian indicó que blogs, tours, destinos y categorías deben compartir estructura. Las portadas y ciertas páginas puntuales pueden variar, con cambios sutiles.
Illapa empezará por inglés; `andeancultures.com` es la opción comercial preferida provisionalmente, no un dominio verificado.

## Decisión candidata
- Un repositorio Illapa y una única base Next.js (`apps/web`).
- Plantillas y componentes comunes en `src/templates` y `src/components`.
- Configuración técnica por mercado en `src/sites/englishglish`, `es`, `pt`.
- Un Payload central exclusivo de Illapa; contenido, medios, permisos y aprobación separados por sitio.
- Despliegues y rollback independientes de cada mercado cuando exista infraestructura operativa.
- La elección de dominio, canonicals y redirecciones corresponde a decisiones SEO independientes.

## Alternativas
1. Un solo despliegue para todos los dominios: menos operación, pero fallo y rollback compartidos.
2. Clonar el proyecto por idioma: favorece divergencia y duplicación de cambios.
3. Aplicaciones distintas por mercado: solo si se demuestra una divergencia funcional significativa.

## Costos y riesgos
- Pruebas y coordinación de versiones por cada despliegue.
- Dependencia compartida de CMS/PostgreSQL, que requiere caché y pruebas de fallos.
- La migración inglesa desde la raíz de `illapa.com` exige plan de URLs antes del corte.
- Un mercado no debe leer borradores ni documentos privados de otro.

## Alcance actual
Este PR solo reorganiza carpetas, crea un registro de mercados y demuestra una portada con variante compartida.
No activa multi-tenancy real, producción, permisos, contratos HTTP, ni rutas por host.

## Criterios para implementación posterior
Sites y autorización probados en Payload; contrato versionado de contenido publicado; `SITE_ID` y Host validados en servidor; despliegues por sitio; E2E y SEO; rollback probado.
