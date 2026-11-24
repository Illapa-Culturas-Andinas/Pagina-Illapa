import { governedImageBlock, proseBlock } from '../src/collections/content/blocks'
import { relation, text } from '../src/collections/content/fieldGroups'
import { editorialCollection } from '../src/editorial/collection'

export function travelResources() {
  return editorialCollection({
    slug: 'travel-resources',
    fields: [
      text('title', true),
      relation('category', 'categories', false),
      relation('tag', 'tags', false),
      { name: 'sections', type: 'blocks', blocks: [proseBlock(), governedImageBlock()] },
    ],
  })
}
