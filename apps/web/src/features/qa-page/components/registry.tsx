import type { ReactNode } from 'react'
import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import type { QaRenderContext } from '../qa-helpers'
import { CtaBlock } from './cta-block'
import { FaqBlock } from './faq-block'
import { GalleryBlock } from './gallery-block'
import { HeadingBlock } from './heading-block'
import { HeroBlock } from './hero-block'
import { ImageBlock } from './image-block'
import { ItineraryBlock } from './itinerary-block'
import { LinksBlock } from './links-block'
import { ListBlock } from './list-block'
import { RelatedContentBlock } from './related-content-block'
import { RichTextBlock } from './rich-text-block'
import { TableBlock } from './table-block'
import { VideoBlock } from './video-block'

type QaComponentEntry = (props: { component: never; context: QaRenderContext }) => ReactNode

export const qaComponentRegistry = {
  heading: HeadingBlock,
  'rich-text': RichTextBlock,
  faq: FaqBlock,
  image: ImageBlock,
  video: VideoBlock,
  gallery: GalleryBlock,
  list: ListBlock,
  links: LinksBlock,
  itinerary: ItineraryBlock,
  table: TableBlock,
  cta: CtaBlock,
  'related-content': RelatedContentBlock,
  hero: HeroBlock,
} satisfies Record<PublicComponentV2['type'], QaComponentEntry>

export function renderQaComponent(
  component: PublicComponentV2,
  context: QaRenderContext,
  key: string,
): ReactNode {
  const Component = qaComponentRegistry[component.type] as (props: {
    component: PublicComponentV2
    context: QaRenderContext
  }) => ReactNode
  return <Component key={key} component={component} context={context} />
}
