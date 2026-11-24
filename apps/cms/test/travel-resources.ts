import { governedImageBlock, proseBlock } from '../src/collections/content/blocks'
import { relation, routeFields, text } from '../src/collections/content/fieldGroups'
import { editorialCollection } from '../src/editorial/collection'
import { travelResourcesProjection } from './travel-resources-public'

export function travelResources(publicRoute = false) {
  const collection = editorialCollection({
    slug: 'travel-resources',
    workspace: { label: 'Recursos de viaje' },
    routable: publicRoute,
    fields: [
      text('title', true),
      ...(publicRoute ? routeFields() : []),
      relation('category', 'categories', false),
      relation('tag', 'tags', false),
      { name: 'sections', type: 'blocks', blocks: [
        proseBlock(), governedImageBlock(),
        // A native block deliberately absent from the anonymous projection.
        ...(publicRoute ? [{ ...proseBlock(), slug: 'fixture-unsupported' }] : []),
      ] },
    ],
  })
  if (publicRoute) collection.custom = { ...collection.custom, illapaPublicExtension: travelResourcesProjection }
  return collection
}
