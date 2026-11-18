# Illapa English — arquitectura SEO y de contenido (propuesta)

> **Estado: DRAFT, no aprobado para producción.** Responsable del planteamiento SEO: Royer (TER-16); revisión técnica: Leonardo (TER-10). Dominio y prioridades comerciales pendientes de aprobación por Marketing. Fecha de revisión: 2026-11-18.

## Evidencia y alcance

- Fuente conceptual: **Plan SEO híbrido — Nueva web inglesa de Illapa**, 17/11/2026, 5 páginas (21 rutas candidatas; 12 propuestas de enlaces desde blogs).
- Contraste de solo lectura con la página inglesa pública y WordPress de `illapa.com` el 18/11/2026. **No** se modificaron contenidos, enlaces, WordPress, DNS ni redirecciones.
- El inventario se usa para conocer productos, necesidades de visitantes y duplicados; **la nueva plataforma será greenfield**, no importación/migración automática de WordPress.
- No se han verificado Search Console, volúmenes de búsqueda, backlinks, conversiones, competidores ni SERP regionales; por tanto, P0/P1/P2 y dominios son hipótesis, no decisiones finales.

## Cómo es realmente el contenido inglés actual

La raíz `https://illapa.com/` es el sitio inglés. Existen páginas comerciales jerárquicas y artículos `/blog/`:

| Tipo presente hoy | Ejemplos públicos verificados | Señal para el diseño |
| --- | --- | --- |
| Catálogo y familias de tour | `/tours/`, `/tours/packages/`, `/tours/trekking/`, `/tours/cusco/`, `/tours/cultural/` | La navegación debe permitir explorar por duración, actividad y destino sin duplicar fichas |
| Tours concretos | `/tours/trekking/salkantay-4-days/`, `/tours/trekking/inca-trail-2-days/`, `/tours/cultural/cusco-7-days/`, `/tours/packages/cusco-4-days/` | Una ficha de producto canónica, vinculable desde varios hubs y experiencias |
| Tours con URL no uniforme | `/tour-machu-picchu-full-day/` | No copiar la jerarquía antigua literalmente; definir el nuevo contrato de URLs antes de publicarlo |
| Informativo y destinos | `/blog/how-to-travel-from-cusco-to-machu-picchu/`, `/blog/tickets-to-machu-picchu/`, `/attractions/` | Guías de preparación, rutas, boletos y destinos deben reforzar productos pertinentes |
| Duplicidad comprobada | `/blog/what-not-to-do-at-machu-picchu/` y `/blog/what-not-to-do-at-machu-picchu-2/` comparten título | Investigar ambos con GSC, contenido, canonical y backlinks antes de decidir acciones |
| Vigencia editorial | `/blog/what-to-bring-to-machu-picchu-2025-guide/` usa 2025 en título/slug | Revisión de fechas y vigencia factual de normas, precios, cupos y servicios |
| Otros temas reales | Humantay, Rainbow Mountain, Ausangate, Choquequirao, Huchuy Qosqo, Sacred Valley, Puno, Arequipa, cultura, viajes familiares, sostenibilidad | Evitar limitar la arquitectura solo a Machu Picchu; priorizar por negocio y demanda verificable |

**Advertencia:** los ejemplos no son un catálogo completo de tours ni implican disponibilidad, precio o vigencia comercial. WordPress utiliza categorías, páginas y tipos de contenido heterogéneos; no reutilizar sus IDs como identificadores de negocio.

## Arquitectura de información candidata — cuatro entradas, un único propietario por contenido

> **Pendiente de aprobación TER-16/TER-10/Marketing.** Esta estructura traduce la intención funcional solicitada por el equipo; las rutas son propuestas, no URLs desplegadas. `/peru-tours/` es comercial, `/experiences/` organiza actividades, `/destinations/` organiza geografía y `/travel-guide/` conserva las guías y artículos originales.

```text
Home
├── Peru Tours                        [catálogo / intención de contratar]
│   ├── Cusco Tours                   [hub: comparar tours que visitan Cusco]
│   ├── Lima Tours                    [hub, solo si la oferta se valida]
│   ├── Machu Picchu Tours            [hub comercial, sin duplicar tours]
│   └── Tour Detail                   [una sola ficha canónica por tour]
├── Experiences                       [hubs por actividad y estilo]
│   ├── Trekking                      [qué es, niveles, guías y tours relacionados]
│   ├── Cultural Experiences          [hubs validados por oferta]
│   └── ...                           [otras experiencias sin colecciones nuevas]
├── Destinations                      [hubs geográficos]
│   ├── Cusco                         [guía del destino, artículos y tours]
│   ├── Lima                          [cuando la oferta y contenido existan]
│   ├── Machu Picchu                  [destino, distinto del hub comercial]
│   └── ...                           [padre/hijo cuando haya jerarquía real]
└── Travel Guide                      [biblioteca de artículos originales]
    ├── Planificación de viaje         [pilares / clusters temáticos]
    ├── Trekking / preparación         [artículos enlazados desde Experiences]
    ├── Cusco / lugares / consejos     [artículos enlazados desde Destinations]
    └── ...                           [más temas sin nuevos tipos de contenido]
```

**Distinción crítica:** el menú es una **vista del contenido**, no la base de datos. Un tour de Salkantay puede aparecer simultáneamente en *Cusco Tours*, *Trekking* y *Cusco Destination*; sigue siendo **un solo registro y una URL**. Un artículo de preparación de trekking aparece tanto en la biblioteca *Travel Guide* como en la sección editorial de *Trekking*; conserva **una sola URL y una única responsabilidad de actualización**. El mismo principio aplica a artículos acerca de Cusco mostrados en *Destinations / Cusco*.

### Contrato de rutas candidato (paths relativos; dominio pendiente)

| Tipo | Patrón candidato | Propósito; política de unicidad |
| --- | --- | --- |
| Home | `/` | Marca, navegación, CTAs |
| Catálogo | `/peru-tours/` | Entrada comercial general |
| Hub comercial | `/peru-tours/cusco-tours/` | Landing y catálogo filtrado de Cusco |
| Hub comercial futuro | `/peru-tours/lima-tours/` | Solo si negocio valida oferta y demanda |
| Hub comercial | `/peru-tours/machu-picchu-tours/` | Comparación de tours: **no** destino ni guía |
| Ficha de tour | `/peru-tours/{tourSlug}/` | **Una ruta por tour/siteId**, independiente de los hubs que lo muestran |
| Experiencia | `/experiences/trekking/` | Introducción, guías destacadas y tours relacionados |
| Destino | `/destinations/cusco/` | Información geográfica, artículos y tours relacionados |
| Subdestino opcional | `/destinations/cusco/{subdestinationSlug}/` | Solo si la relación padre-hijo es estable y aprobada |
| Biblioteca | `/travel-guide/` | Buscador/índice editorial, sin crear páginas vacías |
| Artículo | `/travel-guide/{articleSlug}/` | Ruta única aunque el artículo aparezca en diferentes hubs |
| Institucional | `/responsible-travel/` | Evidencia y política propia, solo con claims verificados |

**Decisión de diseño propuesta:** no crear simultáneamente `/cusco-tours/` y `/peru-tours/cusco-tours/` para servir el mismo hub. Elegir una única URL antes de publicar y mantenerla estable. El prefijo `/peru-tours/` expresa el agrupamiento pedido por negocio y facilita navegación; la mera profundidad de URL **no garantiza** mejor posicionamiento. Alternativas de URL corta solo se evaluarán mediante SERP, GSC y criterios de Marketing, nunca duplicándolas. El slug `cusco-tours` es reservado para el hub y no puede reutilizarse como `tourSlug`.

### Ejemplo relacional de contenido (hipotético, no publicado)

```text
Tour "Salkantay Trek 5 Days" [tourId estable]
  canonical candidate: /peru-tours/salkantay-trek-5-days/
  destinations: [Cusco, Machu Picchu]
  experiences: [Trekking]
  commercial hubs: [Cusco Tours, Machu Picchu Tours]

Article "How to prepare for a high-altitude trek" [articleId estable]
  canonical candidate: /travel-guide/prepare-for-high-altitude-trekking/
  primary topic: Trekking
  related destinations: [Cusco]
  related experiences: [Trekking]
  related tours: [Salkantay Trek 5 Days]
  displayed in: Experiences / Trekking; Destinations / Cusco; Travel Guide
```

El hub `/experiences/trekking/` debe tener contenido introductorio original y útil (actividad, dificultad, preparación, preguntas frecuentes revisadas), una selección de artículos del Travel Guide y una lista de tours de trekking; **no** debe copiar el texto completo del artículo. La página de Cusco explica el destino y enlaza a artículos, experiencias y tours. *Travel Guide* es la colección editorial, **no una cuarta copia** de guías de destinos o experiencias.

### Reglas del router y de gobierno SEO

1. Registrar propiedad de ruta como `(siteId, normalizedPathname)` **única para toda la web**, no únicamente por tipo de contenido. Antes de publicar, comprobar colisiones con páginas, tours, hubs, artículos y slugs reservados; `siteId` nunca se deduce de `locale` ni del Host sin configuración verificada.
2. Mantener IDs estables, slugs normalizados, rutas publicadas inmutables por defecto y un historial explícito de cambios con aprobación. Al renombrar un hub o un tour, evaluar redirección únicamente sobre una URL nueva del mismo sitio, sin crear alias indexables.
3. Modelo relacional many-to-many Tour ↔ Destination, Tour ↔ Experience, Article ↔ Destination/Experience/Tour. Un destino puede tener padre, con prevención de ciclos; el orden de destacados es **curaduría editorial**, no una relación duplicada.
4. Cada artículo tiene una intención principal, un propietario editorial y una URL canónica. Pueden existir varias relaciones para **descubrimiento**, pero no se generan páginas indexables automáticamente por cada etiqueta o combinación de filtros. Los hubs necesitan contenido propio y valor para el usuario.
5. Breadcrumbs usan la **ruta canónica**, no el recorrido previo del visitante: por ejemplo Home → Peru Tours → Salkantay Trek; Home → Experiences → Trekking; Home → Travel Guide → artículo. Los enlaces relacionados atraviesan las cuatro secciones cuando sea útil.
6. Evitar equivalencias falsas: `/destinations/machu-picchu/` explica el lugar; `/peru-tours/machu-picchu-tours/` compara productos; `/travel-guide/tickets-to-machu-picchu/` resuelve boletos, disponibilidad y planificación. Cada página debe justificar una intención propia.
7. Antes de generar un sitemap o canonical, validar dominio aprobado, publicación efectiva, HTTP 200 y política de indexación. Sin publicación pública TER-13 y sin elección de dominio TER-7, el mapa continúa siendo una propuesta.

### Implementación mínima coherente en Payload y Next.js (TER-10/TER-13/TER-27)

- Reutilizar `Sites` (existente) y crear `Tours`, `Destinations`, `Experiences`, `Articles` y `Pages` con campos tipados y relaciones; `Pages` puede representar portadas y hubs tipados por `pageKind` sin crear una colección nueva por sección del menú. Usar `Categories` solo para una clasificación editorial independiente y demostrada, sin publicar nuevas URLs por defecto. Media y Redirects requieren sus propios controles.
- Centralizar la propiedad de `pathname`, validaciones, unicidad, estados y publicación en CMS. Next.js **renderiza** páginas a partir de contratos publicados/versionados; no construye URLs canónicas concatenando categorías, ni consulta tablas PostgreSQL ni decide permisos.
- Payload actual (TER-9) solo soporta workflow seguro para campos planos no localizados: **antes** de introducir itinerarios, FAQs, bloques, arrays y relaciones anidadas, definir una serialización/snapshot determinista, autorización sobre referencias y pruebas de edición concurrente, aprobación de versión, acceso cruzado y rollback. No abrir accesos de escritura directos para sortear la fábrica.
- Compartir código/plantillas entre mercados, pero conservar contenido, rutas, intención, aprobación, dominio y sitemap **por `siteId`**. `hreflang` solo cuando dos piezas sean equivalentes y realmente publicadas en sus respectivos sitios. `apps/web` pertenece a Royer; `apps/cms` y contrato de lectura a Leonardo.
- Priorizar **pocas colecciones con responsabilidades claras**. SRP y separación de contratos son relevantes; añadir capas/servicios/abstracciones nuevas solo para un caso real comprobado, no para cumplir SOLID ceremonialmente.

## Modelo propuesto para TER-10 (sujeto a validación)

No derivar una colección física por cada sección de menú.

| Concepto | Entidad / relación candidata | Razón |
| --- | --- | --- |
| Site | `Sites` existente | Identidad técnica independiente de idioma; `illapa-en`, `global` |
| Tour | Entidad comercial | Duración, resumen, itinerario, paradas, inclusiones/exclusiones, dificultad, disponibilidad validada, imágenes, CTA |
| Destination | Entidad geográfica jerárquica | Padre/hijo, país/región, orientación, tours y guías relacionadas |
| Experience | Taxonomía o entidad editorial ligera | Trekking, cultural, comunidades; no duplicar tours |
| Article | Contenido educativo | Pilar, cluster, comparativa, guía; tema central, autor, revisores, fuentes, fechas |
| LandingPage / Hub | Página tipada o vista de colección | No duplicar Article, Category y TopicHub si comparten estructura y responsabilidad |
| Media | Gobernanza pendiente de TER-11 | Autoría, licencia, alt descriptivo, variantes, pertenencia de sitio |
| Redirect | Registro de cambios de URL solo tras aprobación | Mapeo origen-destino, tipo, propietario y causa; sin activación automática |

Cada entrada publicable debe tener `siteId`, identidad estable, slug único en el **ámbito de su sitio y tipo/ruta**, intención, estado editorial, canonical por URL aprobada, metadatos SEO, propietario de contenido y enlaces relacionados. Definir cómo se representa una relación por múltiples sitios antes de compartir contenidos.

**Dependencia crítica TER-9:** la fábrica editorial actual solo admite campos planos no localizados. Arrays, bloques/itinerarios, FAQs y campos por locale NO están soportados por el contrato de versionado/aprobación; diseñar la extensión y los tests antes de integrar modelos ricos. No permitir guardados directos que salten la aprobación.

## Política de enlaces y coexistencia con WordPress

- Mientras `illapa.com` y el sitio nuevo convivan, las URLs antiguas informativas útiles permanecen publicadas. Un enlace editorial puede apuntar al nuevo dominio **solo cuando la página de destino exista, aporte valor y el dominio esté aprobado**.
- Registrar cada intervención con: origen absoluto, anchor, ubicación del párrafo, destino absoluto, estado HTTP, intención, responsable, fecha, aprobación de Marketing y seguimiento Search Console.
- **301 no es estrategia de tráfico para dos páginas diferentes**. Solo aplicarla al retirar/reemplazar una URL antigua por una sucesora sustancialmente equivalente y con autorización; no redirigir un blog a una Home o a un tour no equivalente.
- Si WordPress permanece en el mismo dominio que el nuevo sitio, definir previamente coexistencia, ownership de rutas y enrutamiento inverso. No declarar enlaces como externos solo porque están en distinta aplicación.
- No cargar URLs con filtros de búsqueda como páginas indexables sin estrategia. Validar los enlaces en HTML renderizado, sin depender exclusivamente de JavaScript.
- Investigar el duplicado de `what-not-to-do-at-machu-picchu` antes de 301/canonical: contenidos, indexación, enlaces y métricas.

## SEO técnico que deben garantizar CMS y Next.js

1. La URL del dominio debe estar **aprobada y verificada** antes de crear `canonical` absolutos. Una canonical autorreferente por ruta pública real; no canonicals inventados durante staging.
2. `hreflang` solo para versiones equivalentes de contenido entre sitios/idiomas, con correspondencia recíproca; la lengua del sitio no impone un país de destino.
3. Sitemap generado solo con URLs 200 indexables/publicadas del sitio correcto; staging bloqueado y, cuando proceda, protegido por autenticación (robots.txt por sí solo no es control de confidencialidad).
4. Breadcrumbs jerárquicos reales, headings útiles, título/metadescripción únicos, enlaces `<a href>` rastreables, `404` para recursos ausentes y redirects únicamente por política.
5. JSON-LD congruente con datos visibles y con los tipos realmente elegibles; no inventar estrellas, precios ni disponibilidad.
6. Imágenes autorizadas con créditos/licencia, `alt` útil, tamaños adaptativos y reglas de privacidad; auditar Core Web Vitals (LCP, INP, CLS) por plantilla.
7. Analítica/Search Console por dominio y mercado con métricas de indexación, clicks, consultas, leads/cotizaciones, enlaces rotos y páginas huérfanas.

## Criterio para priorizar P0/P1/P2

No congelar el orden del plan original solo por intuición. Por cada URL o clúster, guardar:
- Demanda / intención SERP observada, mercados de procedencia y fecha de medición.
- Rendimiento anterior GSC y backlinks si existen.
- Tours/servicios confirmados, capacidad operativa, margen o prioridad comercial **aprobada**.
- Competencia/cobertura editorial, esfuerzo y dependencias de plantillas.
- Riesgo de canibalización, página propietaria y responsable de mantenimiento.

Sin esos datos, la prioridad se etiqueta **hipótesis**, no resultado cuantificado. Investigar audiencias US, UK y otras sin asumir que inglés = US.

## Criterio de aceptación y propietarios

- **Royer (TER-16, /web):** refinar mapa de intención/URLs, briefs por hub, enlaces, estudio SERP, navegación, plantillas y HTML SEO. No implementar acceso directo a la base.
- **Leonardo (TER-10, /cms):** modelo versionado, relaciones, política de slugs/canonical por `siteId`, campos SEO, editorial y contrato de lectura aprobada. No alterar `apps/web` sin coordinar.
- **Marketing:** aprobar dominio, oferta comercial, claims, prioridades de mercado y política de enlaces/301.
- **Redactores:** seguir `WRITER_BRIEF_TEMPLATE.md`, confirmar hechos con fuentes actuales, solicitar revisión, no autopublicar.

Aprobar esta guía únicamente cuando cada URL tenga dueño semántico, brief, evidencia comercial y decisión de dominio. Hasta entonces, mantener **propuesta**.
