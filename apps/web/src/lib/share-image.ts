import type { PublicPage } from '@platform/contracts/content'

/** Imagen con la que se comparte una página: la suya y, si no tiene, la de su portada o la de su primera tarjeta. */
export function shareImage(page: Pick<PublicPage, 'image' | 'components'>) {
  if (page.image) return page.image
  for (const component of page.components) {
    if (component.type === 'hero' && component.image) return component.image
    if (component.type === 'page-cards') {
      const card = component.items.find(item => item.image)
      if (card) return card.image
    }
  }
  return undefined
}
