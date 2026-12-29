import { t, type Localize, type T } from './types.ts'

/**
 * Los cuatro pilares del sitio. Cada uno responde a una intención de búsqueda y tiene su propia
 * dirección; las páginas se enlazan entre pilares por sus temas, sin duplicarse en dos rutas.
 * Tours y guía conservan las direcciones de illapa.com, que ya tienen posición en los buscadores.
 */
export const sections = {
  destinations: t('destinations', 'destinos', 'destinos'),
  experiences: t('experiences', 'experiencias', 'experiencias'),
  tours: t('tours', 'tours', 'passeios'),
  guide: t('blog', 'blog', 'blog'),
  /** Fuera de los pilares: lo que la empresa hace por el ambiente y las comunidades. */
  responsible: t('responsible-travel', 'viaje-responsable', 'viagem-responsavel'),
} satisfies Record<string, T>

export const sectionUrl = (p: Localize, section: keyof typeof sections) => `/${p(sections[section])}/`

/** Lugares con su grupo de temas completo: guía pilar, artículos y selección de tours. */
export type Cluster = 'machu-picchu' | 'cusco'

/** Selecciones de tours: páginas comerciales con dirección propia, fuera de los pilares. */
export const tourHubs: Record<Cluster, T> = {
  'machu-picchu': t('machu-picchu-tours', 'tours-machu-picchu', 'passeios-machu-picchu'),
  cusco: t('cusco-tours', 'tours-cusco', 'passeios-cusco'),
}
export const tourHubUrl = (p: Localize, cluster: Cluster) => `/${p(tourHubs[cluster])}/`

/** Página de campañas: una sola dirección fija, aunque las campañas cambien. */
export const campaignsSlug = t('peru-tour-deals', 'ofertas-tours-peru', 'ofertas-passeios-peru')

/** Cierre de los artículos de un grupo: los enlaza con su guía pilar y con sus tours. */
export const pillarNotes: Record<Cluster, T> = {
  'machu-picchu': t(
    'This article is part of our [Machu Picchu travel guide](machu-picchu-guide). If you already have dates in mind, compare the [Machu Picchu tour options](machu-picchu-tours).',
    'Este artículo es parte de nuestra [guía de viaje a Machu Picchu](machu-picchu-guide). Si ya tiene fechas en mente, compare las [opciones de tours a Machu Picchu](machu-picchu-tours).',
    'Este artigo faz parte do nosso [guia de viagem a Machu Picchu](machu-picchu-guide). Se já tem datas em mente, compare as [opções de passeios a Machu Picchu](machu-picchu-tours).',
  ),
  cusco: t(
    'This article is part of our [Cusco travel guide](cusco-guide). If you already have dates in mind, compare the [tours from Cusco](cusco-tours).',
    'Este artículo es parte de nuestra [guía de viaje a Cusco](cusco-guide). Si ya tiene fechas en mente, compare los [tours desde Cusco](cusco-tours).',
    'Este artigo faz parte do nosso [guia de viagem a Cusco](cusco-guide). Se já tem datas em mente, compare os [passeios desde Cusco](cusco-tours).',
  ),
}
