# CMS Illapa — mapa de capacidades, roles y gates de entrega

> Corte historico del 23/11/2026: esta matriz conserva el estado anterior a la consolidacion. Estado actual del candidato: PR Draft #10-25 reunidos en `agent/illapa-cms-release-candidate`; `main` permanece separado. El candidato incluye medios gobernados, taxonomias, ajustes por sitio y lectura publica por ruta, listados y ajustes, con revision humana y gates operativos pendientes. Consulte el codigo y CI del HEAD del candidato para verificar cada capacidad.

> Fuente de verdad técnica: código en `main`, migraciones y CI del HEAD exacto.
> Fuente de verdad de planificación: Linear. Estado de corte: 23/11/2026.
> Este documento distingue **integrado**, **en PR** y **pendiente**. Ningún elemento
> `en PR` debe tratarse como instalado en `main`.

## 1. Arquitectura objetivo y límites

```text
Visitante / turista
    └── apps/web (Next.js, responsable Royer)
        ├── plantillas Home, Tour, Destination, Article, Hub
        ├── SEO técnico, navegación, accesibilidad y métricas
        └── contrato público VERSIONADO TER-13 (PENDIENTE)
                  │ respuestas DTO filtradas por sitio/publicación
                  ▼
              apps/cms (Payload, responsable Leonardo)
                  ├── identidad Sites + Users + SiteMemberships
                  ├── workflow editorial por versión exacta
                  ├── Pages, Articles, Tours, Destinations, Experiences
                  ├── rutas y relaciones internas, evidencia SEO
                  ├── Media privado con derechos/licencias (PR #10)
                  └── PostgreSQL 17 + volúmenes privados
    └── apps/api (futuros formularios y negocio: TER-32)
```

**Reglas verificadas:** `apps/web` no accede a SQL ni importa internals de Payload.
`apps/api` no modifica tablas Payload. Los deploys Next por mercado y su
Host/domain trust todavía son decisiones e implementaciones separadas.
`illapa.com`/WordPress se mantienen intactos: no hay migración masiva de posts
ni redirecciones automáticas. No inferir un sitio válido de un Host no verificado.

**Tecnología fijada en el CMS integrado:** Payload 3.93.0, Next 16.3.3,
React 19.2.6, PostgreSQL 17, Node 24.22.1 y pnpm 11.28.11.
Es un monolito modular inicial: no añadir otro backend, cola, motor de búsqueda
o microservicio por moda. `push:false`; migraciones incrementales, nunca
`migrate:reset/fresh` contra datos persistentes.

## 2. Roles y responsabilidades efectivas (TER-8/9)

| Identidad/rol | Capacidades | Límites |
| --- | --- | --- |
| `administrator` global | Administrar Users, Sites y concesiones | No obtiene automáticamente editor/reviewer/publisher; no puede conceder roles editoriales a sí mismo |
| `member` con `editor` en un sitio | Crear/editar borradores, relacionar contenidos, enviar a revisión; en PR #10 cargar/corregir media | No puede aprobar su propia versión ni publicar |
| `member` con `reviewer` en un sitio | Aprobar o rechazar versiones independientes; en PR #10 revisar media | Autor de la versión no puede autoaprobar, aunque conserve ambos roles |
| `member` con `publisher` en un sitio | Publicar una versión previamente aprobada; en PR #10 retirar media con motivo | No puede sustituir el contenido aprobado ni saltar etapas |
| Sin membresía o sesión vigente | No accede al espacio editorial del sitio | Deny by default para REST, Local API y recursos privados |

Una persona puede mantener más de una concesión por sitio; el control es por
**acción, sitio, autor y revisión**, no por etiquetas de usuario. Las concesiones
no se editan: se revocan y crean otras. La modificación de concesiones exige
otro administrador y genera auditoría. Un token válido no invalida una
revocación posterior; la autoridad se vuelve a comprobar en el servidor.

**States de Sites:** `draft` permite redactar y revisar pero no publicar;
`active` permite publicar; `archived` congela escrituras y conserva
lecturas históricas autorizadas. Ninguno activa dominios o DNS.

**Estados del contenido:** create/edit → `draft`; submit → `in-review`;
approve → `approved`; reject/return devuelve al trabajo editorial;
publish → `published`. El ID de versión nativo y la huella SHA-256
protegen la decisión; una edición exige revisión nueva. Publicar usa solo
el snapshot aprobado, no los campos enviados por quien publica.

## 3. Modelo de contenido y SEO (TER-10 integrado)

| Colección | Qué representa | Regla principal |
| --- | --- | --- |
| `destinations` | Geografía, jerarquía padre-hijo, breadcrumb | Sin ciclos; relaciones del mismo sitio |
| `experiences` | Actividad/tipo de experiencia | Reutilizar su identidad sin duplicar Tours |
| `tours` | Oferta editorial, itinerario, inclusiones, FAQ, CTA | Datos comerciales reales por verificar; sin precios/inventario ficticios |
| `articles` | Guías, pilares, clusters, comparativas, fuentes | Autor y referencias; intención de búsqueda |
| `pages` | Home, institucional, `commercial-hub`, biblioteca | Bloques limitados y relación con contenido existente |

**Categories y Tags:** en `main` no existen como colecciones separadas. El candidato las registra por sitio con jerarquia, slug, imagen gobernada, orden e intencion de indexacion. No equivalen a Destinations ni Experiences. La CategoryPage y su URL requieren acuerdo con TER-24/Royer; las etiquetas no generan rutas publicas por defecto.

El contenido editorial vive **por sitio**, no por campos localizados. `siteId`,
mercado e idioma principal son conceptos independientes; dos sitios en inglés
no comparten automáticamente publicaciones. Los locales en Media del PR #10
se usan para título/alt, no para traducir todas las colecciones.

Cada entidad tiene ruta propuesta normalizada, SEO title/description e
`indexIntent`; existe una única reserva de pathname por sitio, con historia
y registro de cambios. La ruta publicada anterior queda protegida de
reutilización. Un cambio de URL requiere motivo, decisión e impacto revisados.
Aún **no** hay canonical absoluto, sitemap/hreflang activo, redirects 301,
dominio comercial aprobado ni exposición pública (TER-16, TER-29, TER-7/13).

El orden editorial habitual es publicar Destinations/Experiences, después
Tours/Articles, y al final hubs/Pages que los relacionan; esto no sustituye
la decisión de SEO/comercial del equipo.

## 4. Media (TER-11 en PR #10, todavía NO integrado)

`agent/illapa-ter-11-media-governance` propone:
- Ingreso de imágenes/PDF en carpeta privada y variantes WebP.
- Derechos, licencia, evidencia, título y alt; permisos por sitio.
- Revisión independiente, corrección en una nueva revisión con linaje.
- Retirada auditable que conserva historia pero impide nueva descarga.
- Control de referencias a medias publicadas/vigentes en submit/approve/publish.
- Reconciliación de blobs con guard y espera de 24 h; volúmenes Docker.

**Nunca interpretar `state='published'` como licencia vigente:** una tabla
separada `media_withdrawals` registra la retirada. TER-13 debe respetar
`available_media` y sus reglas de caché. Las URLs `/assets/...` actuales
son PRIVADAS y requieren sesión; no pasarlas como URLs públicas a Royer.
El análisis de PDF no es antivirus. La publicación anónima requiere un
diseño independiente y seguridad revisada.

Antes del merge de PR #10: CI del HEAD que incluya restauración del volumen,
inspección del diff, revisión humana y gates operativos explícitos.
La prueba CI no equivale a backup operativo de staging.

## 5. Qué existe y qué no para Royer

**En `main`:** un CMS privado con sesiones, roles por sitio, flujos de
contenido, modelos, relaciones, versiones, rutas y resolver interno
`resolvePublishedRoute`. Admin `/admin/editorial`, tests reales
REST/Local API, PostgreSQL, Chromium y Docker local.

**En PR #10:** Medios editoriales en `/admin/medios`, rutas privadas de
archivos, control de licencias y herramientas de recuperación.

**No existe aún:** `GET /v1/...` definitivo para turistas; DTO público,
autorización entre servicios, invalidación de caché ante retirada,
adaptador Next de Royer, integración de formularios de Ventas, staging con
TLS/secretos/backup demostrado y despliegues por mercado.

**Handoff:** `docs/content-model/TER-13-HANDOFF.md` del PR #10 es una
**propuesta**, no un contrato integrado. Royer puede avanzar con mocks
tipados y plantillas, pero no consumir endpoints imaginarios.

## 6. Definición de terminado por hito

| Linear | Entregable de cierre | Estado al 23/11/2026 |
| --- | --- | --- |
| TER-8/9/10 | Sites, membresías, aprobación exacta, contenido/rutas | `Done` en Linear y código en `main` |
| TER-11 | Media gobernados + recuperación de DB/bytes + auditoría | `In Progress`, PR #10 Draft |
| TER-13 | API/DTO pública v1, sitio de confianza, solo snapshot publicado, URLs seguras, errores, caché/invalidez, tests de contrato | `Todo` |
| TER-33 | Staging real autorizado con TLS, secretos, migraciones, backup/restore, health y alertas | `Todo` |
| TER-34 | QA REST/Local API y staging, roles cruzados, recuperación y evidencias | `Todo`, bloqueado por TER-13 |
| TER-36 | Reproducibilidad Windows Docker Desktop y recuperación sin borrar volúmenes | `In Review` |
| TER-32 | Endpoint de consultas comercial (antiabuso, trazabilidad y Ventas) | `Todo`, responsabilidad backend |
| TER-7/16/29 | Dominio, SEO de negocio, canonicals/hreflang y validaciones | Decisiones/implementación separadas |

Un estado `Done` en Linear no prueba por sí solo que el mercado inglés
tenga datos reales aprobados. El CMS proporciona estructura; Marketing y
operaciones deben validar itinerarios, duración, claims, fuentes, licencia
y las rutas estratégicas.

## 7. Gates y criterios de code review

- **Aislamiento:** no acceder a entidades/medios de otro sitio ni por REST,
  Local API, paths o relaciones. Probar denegaciones, no solo escenarios felices.
- **Autoridad:** comprobar actor, membresía actual, rol requerido, separación
  autor/revisor y validez del snapshot en cada transición.
- **Consistencia:** migraciones incrementales, DB/medios coherentes,
  snapshots aprobados inmutables; restore probado en clon.
- **Entrega:** no exponer hashes, evidencia, usuarios internos, drafts ni
  contratos sin versión. Los errores no filtran existencia de otro sitio.
- **Trabajo colaborativo:** PR aislado por ticket, CI del HEAD final, revisión
  de seguridad independiente, comentario de evidencias y revisión humana.
  Ningún agente debe fusionar a `main` automáticamente.

Esta arquitectura está pensada para evolucionar con costos iniciales bajos.
Adoptar más herramientas requiere demostrar una limitación real de esta base,
su costo de operación y la evidencia de mejora.
