import type { PageCard, TourFacts } from '../../../../../packages/contracts/content.ts'
import type { Category, Page } from '../../payload-types.ts'
import { image, list, num, str, type Context } from './values.ts'

type FactsSource = {
  days?: number | null
  nights?: number | null
  priceFrom?: number | null
  currency?: string | null
  groupSize?: string | null
  maxAltitude?: string | null
  difficulty?: string | null
  route?: string | null
}

export function facts(block: FactsSource): TourFacts {
  return {
    days: num(block.days),
    nights: num(block.nights),
    priceFrom: num(block.priceFrom),
    currency: str(block.currency) ?? 'USD',
    groupSize: str(block.groupSize),
    maxAltitude: str(block.maxAltitude),
    difficulty: str(block.difficulty),
    route: str(block.route),
  }
}

/** Tarjeta de una página relacionada. Los datos de un tour salen de su componente «Datos del tour». */
export function card(page: Page, context: Context): PageCard {
  const tourFacts = list(page.components).find(block => block.blockType === 'tour-facts' && !block.hidden)
  const category = page.category && typeof page.category === 'object' ? (page.category as Category).title : undefined
  return {
    title: page.title,
    path: page.path ?? '/',
    excerpt: str(page.excerpt),
    image: image(page.image, context, 'card'),
    publishedAt: str(page.publishedAt),
    category: str(category),
    facts: tourFacts?.blockType === 'tour-facts' ? facts(tourFacts) : undefined,
  }
}
