import type { Component, PublicPage, SiteLocale } from '../../../../packages/contracts/content.ts'
import { projectComponents } from '../catalog/index.ts'
import { card } from '../catalog/shared/card.ts'
import { image, str, type Context } from '../catalog/shared/values.ts'
import type { Category, Page, Site } from '../payload-types.ts'

/**
 * Proyección de una página al contrato público. Funciones puras: reciben documentos ya
 * leídos (con sus relaciones) y devuelven solo los campos del contrato.
 */
const join = (siteUrl: string, path: string) => siteUrl.replace(/\/+$/, '') + path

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
    image: image(doc.image, context),
    category: category?.path ? { title: category.title, path: category.path } : undefined,
    publishedAt: str(doc.publishedAt),
    seo: {
      title: str(doc.seo?.title) ?? doc.title,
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
export function categoryPage(category: Category, pages: Page[], site: Site): PublicPage {
  const context: Context = { locale: site.locale }
  const path = category.path ?? '/'
  const cards = pages.map(item => card(item, context))
  const cover = image(category.image, context)
  const description = str(category.description)
  const components: Component[] = []
  if (cover) {
    components.push({
      type: 'hero',
      id: 'category-hero',
      heading: category.title,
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
    title: category.title,
    path,
    template: 'category',
    excerpt: description,
    image: cover,
    seo: { title: category.title, description, noindex: false },
    url: join(site.url, path),
    alternates: [],
    components,
  }
}
