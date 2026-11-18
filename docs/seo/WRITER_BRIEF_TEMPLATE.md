# Plantilla de brief SEO — Illapa English

> Copiar este documento por pieza editorial cuando exista el workflow real de TER-10. No publicar contenido fuera de la aprobación TER-9.

## 1. Identidad y responsabilidad

- Sitio / mercado: `illapa-en` / `global` (validar si cambia).
- Tipo: Tour / Destination / Experience / Guide pillar / Guide cluster / Landing.
- Responsable editorial y revisor distinto del autor:
- Fecha de investigación, actualización y próxima revisión:
- Estado: Idea / En preparación / En revisión / Aprobado / Publicado.
- URL candidata y dominio **aprobado**:
- Fuente / métrica de prioridad P0/P1/P2 (o “hipótesis no validada”):

## 2. Intención y diferenciación

- Consulta principal y mercado objetivo:
- Pregunta o problema que el usuario intenta resolver:
- Tipo de SERP observado, fecha y fuentes:
- Otras preguntas/intenciones secundarias:
- Páginas internas cercanas y motivo por el que **no** se canibalizan:
- Hub/pilar principal y destino(s)/experiencia(s)/tour(s) relacionados:
- Acción esperada (informarse, comparar, solicitar cotización), sin CTA forzado.

## 2A. Ruta canónica y relaciones (obligatorio)

- Identidad estable en CMS (`siteId`, tipo e ID de contenido; no copiar IDs WordPress):
- `pathname` candidato, reservado y **único entre todos los tipos del sitio**:
- URL canónica aprobada y estado de publicación (si no hay dominio, marcar **pendiente**):
- Si es tour: hubs comerciales donde aparecerá, destinos y experiencias (mantener **una sola** ficha canónica):
- Si es artículo: intención única, tema principal, destinos/experiencias/tours relacionados y secciones donde aparecerá como **enlace/resumen**, no copia:
- Si es hub: `pageKind` (Peru Tours / Experience / Destination / Travel Guide), propósito propio y curaduría de artículos/tours relacionados:
- Posibles solapamientos con otros artículos, hubs o slugs reservados; responsable de resolverlos:
- Breadcrumbs derivados de la ruta canónica, independientemente del hub de entrada:
- Cambios de URL existentes: motivo y aprobación; no crear alias indexables ni 301 sin autorización:

**Ejemplo:** un artículo original en `/travel-guide/{articleSlug}/` puede mostrarse desde `/experiences/trekking/` y `/destinations/cusco/` sin generar nuevas URLs del artículo. No producir varios artículos para la misma intención solo para rellenar las categorías.

## 3. Estructura que recibirá la plantilla

- H1 único:
- Title SEO propuesto y meta description:
- Introducción: utilidad real en 2–3 frases.
- H2/H3 según preguntas y orden lógico (no relleno por densidad de keywords).
- Fuentes verificables de datos (entidad, enlace, fecha de consulta):
- Recursos visuales: licencia/propiedad, autor, alt y crédito.
- Breadcrumbs esperados:
- 2–5 enlaces internos propuestos con anchor contextual y propósito de cada uno:
- Canonical/hreflang solo si el dominio y equivalencias están aprobados.
- Advertencias normativas o de seguridad relevantes para visitantes:

## 4. Campos específicos si es Tour

- Tour/productId canónico, modalidades y duración verificadas.
- Inicio/fin, noches, dificultad, restricciones, disponibilidad real.
- Itinerario por día o tramo (cada paso comprobado con Operaciones).
- Incluye / no incluye; política de cancelación y seguridad.
- Precios: moneda, vigencia y condiciones; **no publicar importes no confirmados**.
- Imágenes y alt; puntos de interés; preguntas frecuentes verificadas.
- CTA hacia cotización/reserva autorizada y responsable de la oferta.

## 5. Control de calidad y aprobación

- [ ] La pieza responde una intención propia y no repite otra URL.
- [ ] Nombres geográficos, horarios, boletos, circuitos y accesos contrastados con fuentes actuales.
- [ ] El tour existe realmente; precio/servicio/claims aprobados por negocio.
- [ ] Inglés natural, precisión terminológica y estilo profesional; sin traducción automática sin revisión.
- [ ] Título, H1, enlaces, fuentes, imágenes, accesibilidad y metadatos revisados.
- [ ] No hay contenido artificial repetitivo ni citas inventadas por IA.
- [ ] Revisor distinto del autor valida **la versión exacta**; cambios posteriores requieren nueva aprobación.
- [ ] Enlace y URL canónica probados sobre HTML final, sin errores 404 o redirecciones inesperadas.
- [ ] Publicación exclusivamente por workflow autorizado; fecha de revisión programada.

**No se autorizan redirecciones automáticas desde WordPress.** Registrar propuesta de enlace contextual por separado y obtener aprobación.
