import type { PublicContentV1, RichNode } from '../src/public/v1'

const body: RichNode = { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Synthetic development content', format: 0 }] }] }
const common = { schemaVersion: 1 as const, siteId: 'ter10-en', title: 'Synthetic development content', summary: 'No commercial offer', body,
  media: { hero: null, social: null, gallery: [] },
  seo: { title: 'Synthetic development content', description: 'No commercial offer', indexIntent: 'noindex' as const },
  breadcrumbs: [], contextualLinks: [], related: {}, highlights: [] }

export const publicFixtures = [
  { ...common, collection: 'tours', pathname: '/tours/fixture/', details: { durationDays: 5, itinerary: [{ stage: 1, title: 'Preparation', description: body }], inclusions: [], exclusions: [], faq: [] } },
  { ...common, collection: 'destinations', pathname: '/destinations/fixture/', details: { geographicDescription: 'Synthetic location', parent: null, children: [], childrenTruncated: false } },
  { ...common, collection: 'experiences', pathname: '/experiences/fixture/', details: { activityIdentity: 'synthetic-activity' } },
  { ...common, collection: 'articles', pathname: '/articles/fixture/', details: { primaryTopic: 'Synthetic topic', searchIntent: 'Informational', authorName: 'Development author', editorialKind: 'guide', sources: [] } },
  { ...common, collection: 'pages', pathname: '/pages/fixture/', details: { pageKind: 'library', sections: [{ type: 'prose' as const, heading: 'Synthetic section', body }] } },
] satisfies PublicContentV1[]
