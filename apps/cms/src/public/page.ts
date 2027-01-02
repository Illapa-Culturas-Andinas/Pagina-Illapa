import type { Component, PublicPage, SiteLocale } from '@platform/contracts/content'
import { projectComponents } from '../catalog/index.ts'
import { card } from '../catalog/shared/card.ts'
import { image, str, type Context } from '../catalog/shared/values.ts'
import type { Category, Page, Site } from '../payload-types.ts'

/**
 * Proyección de una página al contrato público. Funciones puras: reciben documentos ya
 * leídos (con sus relaciones) y devuelven solo los campos del contrato.
 */
export const join = (siteUrl: string, path: string) => siteUrl.replace(/\/+$/, '') + path

/** `site` es el sitio de la página; `translations`, la misma página publicada en otros sitios (con su sitio leído). */
export function page(
  doc: Page,
  site: Site,
  translations: Pick<Page, 'path' | 'site'>[] = [],
  draft = false,
): PublicPage {
  const context: Context = { locale: site.locale, draft }
  const path = doc.path ?? '/'
  const category = doc.category && typeof doc.category === 'object' ? doc.category : null
  const template = doc.template && typeof doc.template === 'object' ? doc.template : null
  return {
    id: doc.id,
    title: doc.title,
    path,
    template: str(template?.key) ?? null,
    excerpt: str(doc.excerpt),
    image: image(doc.image, context, 'full'),
    category: category?.path ? { title: category.title, path: category.path } : undefined,
    publishedAt: str(doc.publishedAt),
    author: str(doc.byline?.author) ? { name: str(doc.byline?.author)!, role: str(doc.byline?.role) } : undefined,
    reviewedAt: str(doc.byline?.reviewedAt),
    updatedAt: str(doc.updatedAt),
    topics: (doc.topics ?? []).flatMap(topic =>
      topic && typeof topic === 'object' && topic.path ? [{ title: topic.title, path: topic.path }] : [],
    ),
    seo: {
      title: str(doc.seo?.title) ?? doc.title,
      ownTitle: Boolean(str(doc.seo?.title)),
      description: str(doc.seo?.description) ?? str(doc.excerpt),
      noindex: Boolean(doc.seo?.noindex),
    },
    url: join(site.url, path),
    alternates: translations.flatMap(other =>
      other.site && typeof other.site === 'object' && other.path
        ? [{ locale: other.site.locale as SiteLocale, url: join(other.site.url, other.path) }]
        : [],
    ),
    components: projectComponents(doc.components, context),
  }
}

/** Sin página propia, una categoría se muestra con su portada y el listado de sus páginas publicadas. */
export function categoryPage(
  category: Category,
  pages: Page[],
  site: Site,
  pagination: { page: number; totalPages: number } = { page: 1, totalPages: 1 },
): PublicPage {
  const context: Context = { locale: site.locale }
  const path = category.path ?? '/'
  const cards = pages.map(item => card(item, context))
  const cover = image(category.image, context, 'hero', category.smallImage)
  const description = str(category.description)
  // El nombre es corto, para el menú y las migas; su página puede llevar un título que diga más.
  const title = str(category.heading) ?? category.title
  const components: Component[] = []
  if (cover) {
    components.push({
      type: 'hero',
      id: 'category-hero',
      heading: title,
      text: description,
      image: cover,
      buttons: [],
    })
  }
  if (cards.length) {
    const style = cards.some(item => item.facts) ? 'tours' : 'posts'
    components.push({ type: 'page-cards', id: 'category', style, layout: 'grid', items: cards })
  }
  return {
    id: 0,
    title,
    path,
    template: 'category',
    excerpt: description,
    image: image(category.image, context, 'full'),
    // Cada página del listado es una dirección propia, con su canónica.
    seo: {
      title: pagination.page > 1 ? `${title} (${pagination.page})` : title,
      ownTitle: false,
      description,
      noindex: false,
    },
    url: join(site.url, path) + (pagination.page > 1 ? `?page=${pagination.page}` : ''),
    updatedAt: str(category.updatedAt),
    topics: [],
    pagination: pagination.totalPages > 1 ? pagination : undefined,
    alternates: [],
    components,
  }
}
