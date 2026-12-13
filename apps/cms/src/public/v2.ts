import type { Payload } from 'payload'
import { componentProfile, parseVideoUrl, validateExternalLink } from '../../../../packages/contracts/components-v1.ts'
import { isPublicPageV2, type PublicComponentInstanceV2, type PublicLinkV2, type PublicPageV2 } from '../../../../packages/contracts/public-page-v2.ts'
import { effectiveIndexes, instanceSchemaVersion, resolveComposition } from '../editorial/composition/resolve.ts'
import { validateComponents } from '../editorial/components.ts'
import { hasExternalImages, publishedImageHosts } from '../editorial/componentPolicy.ts'
import type { DB } from '../editorial/composition/store.ts'
import { compositionOf } from './read-cache.ts'
import { galleryItems } from './contract.ts'
import { array, id, record, requiredString, type RouteImageUse } from './projections.ts'
import { PublicReadError } from './query.ts'
import { publicSnapshot } from './snapshot.ts'
import { projectRoute, type V2Variant } from './v1.ts'
import type { PublicImage, PublicLink, RichNode } from './contract.ts'
import { preparePublicProfile, projectPublicProfile } from './profile'

/** ADR-007 §2.8: public page contract v2. It reuses the v1 core (route claim,
 * attested event, exact native version, fingerprint, site lifecycle, media and
 * link availability) and only replaces the projection of unified pages. */

type Row = Record<string, unknown>
type Context = {
  rich: (value: unknown) => RichNode
  resolve: (value: unknown, fallback?: 'pages') => PublicLink | null
  image: (use: RouteImageUse, mediaId: string | null, alt?: unknown) => PublicImage
}
type ComponentProjection = {
  project: (row: Row, context: Context, section: number) => Row | Row[] | null
  imageIds?: (row: Row) => (string | null)[]
}

const nonEmpty = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined
const link = (value: PublicLink | null): PublicLinkV2 | null => value ? { pathname: value.pathname, title: value.title } : null
const galleryRows = (row: Row) => {
  if (!Array.isArray(row.items) || row.items.length > galleryItems || !row.items.every(record)) throw new PublicReadError(503)
  return row.items as Row[]
}

const components: Readonly<Record<string, ComponentProjection>> = {
  heading: { project: row => ({ type: 'heading', level: Number(row.level), text: requiredString(row.text) }) },
  'rich-text': { project: (row, { rich }) => ({ type: 'rich-text', body: rich(row.body) }) },
  prose: { project: (row, { rich }) => [{ type: 'heading', level: 2, text: requiredString(row.heading) }, { type: 'rich-text', body: rich(row.body) }] },
  faq: { project: row => ({ type: 'faq', items: array(row.items).map(item => ({ question: requiredString(item.question), answer: requiredString(item.answer) })) }) },
  'governed-image': {
    imageIds: row => row.source === 'external' ? [] : [id(row.image)],
    project: (row, { image }, section) => ({ type: 'image', ...(nonEmpty(row.heading) ? { heading: row.heading } : {}),
      image: row.source === 'external' ? { source: 'external', url: validateExternalLink(row.externalUrl), alt: row.alt, license: row.license, credit: row.credit } : image({ section }, id(row.image)) }),
  },
  hero: {
    imageIds: row => [id(row.image)],
    project: (row, { image }, section) => ({ type: 'hero', heading: requiredString(row.heading),
      ...(nonEmpty(row.text) ? { text: row.text } : {}), image: image({ section }, id(row.image)) }),
  },
  gallery: {
    imageIds: row => galleryRows(row).map(item => id(item.image)),
    project: (row, { image }, section) => ({ type: 'gallery', ...(nonEmpty(row.heading) ? { heading: row.heading } : {}),
      items: galleryRows(row).map((item, at) => ({ image: image({ section, item: at }, id(item.image)),
        ...(nonEmpty(item.caption) ? { caption: item.caption } : {}) })) }),
  },
  video: {
    project: row => {
      try { return { type: 'video', ...parseVideoUrl(row.url), title: requiredString(row.title) } } catch { throw new PublicReadError(503) }
    },
  },
  list: { project: row => ({ type: 'list', style: row.style === 'number' ? 'number' : 'bullet', items: array(row.items).map(item => requiredString(item.text)) }) },
  links: {
    project: (row, { resolve }) => ({ type: 'links', items: array(row.items).flatMap((item): Row[] => {
      if (item.kind === 'external') {
        try { return [{ kind: 'external', label: requiredString(item.label), url: validateExternalLink(item.url) }] } catch { throw new PublicReadError(503) }
      }
      // An internal link to a page that is not publicly available is omitted.
      const target = link(resolve(item.page, 'pages'))
      return target ? [{ kind: 'internal', label: requiredString(item.label), target }] : []
    }) }),
  },
  itinerary: { project: row => ({ type: 'itinerary', stages: array(row.stages).map(stage => ({ day: stage.day, title: requiredString(stage.title), description: requiredString(stage.description) })) }) },
  table: {
    project: row => ({ type: 'table', caption: requiredString(row.caption), columns: array(row.columns).map(column => requiredString(column.label)),
      rows: array(row.rows).map(tableRow => array(tableRow.cells).map(cell => typeof cell.value === 'string' ? cell.value : '')) }),
  },
  cta: {
    project: (row, { resolve }) => {
      const target = link(resolve(row.target))
      return target ? { type: 'cta', heading: requiredString(row.heading), ...(nonEmpty(row.text) ? { text: row.text } : {}), label: requiredString(row.label), target } : null
    },
  },
  selection: {
    project: (row, { resolve }) => ({ type: 'related-content', heading: requiredString(row.heading),
      items: (Array.isArray(row.items) ? row.items : []).flatMap(item => link(resolve(item)) ?? []) }),
  },
}

/** Governed media a component needs to be served: the same table the
 * projection and its media requirement use (v1.ts requiredMedia → 404 when one
 * is missing). The template impact (editorial/composition/impactMedia.ts) uses
 * it for components that a template publication makes effective again (R2-1). */
export const componentHasImages = (type: unknown) => typeof type === 'string' && Object.hasOwn(components, type) && !!components[type].imageIds
export function componentImageIds(row: Row): (string | null)[] {
  const block = typeof row.blockType === 'string' && Object.hasOwn(components, row.blockType) ? components[row.blockType] : undefined
  return block?.imageIds?.(row) ?? []
}

/** TER-46/47 · Effective components of a unified page: the latest publication
 * of its linked template combined with this approved revision (or, for a free
 * page, its own visible instances in stored order). Hidden instances, retired
 * slots and unresolved locals never reach the projection, its media
 * requirements or its links. `index` is the native position of the instance in
 * the revision: image URLs stay bound to the instance, not to its place. */
export function componentSections(data: Row) {
  const sections = data.sections ?? []
  if (!Array.isArray(sections) || sections.length > 100) throw new PublicReadError(503)
  const composition = compositionOf(data)
  // Every snapshot is read through read-cache.ts; a linked page without its
  // template publication in the same snapshot is never served.
  if (!composition && data.template != null) throw new PublicReadError(503)
  const resolved = resolveComposition({ pageId: composition?.page ?? null, sections, template: composition?.template ?? null })
  return resolved.entries.map(({ row, index, instanceId, origin, slotId }) => {
    if (typeof row.blockType !== 'string' || !Object.hasOwn(components, row.blockType)) throw new PublicReadError(503)
    const block = components[row.blockType]
    const instance: PublicComponentInstanceV2 = { id: instanceId, origin, schemaVersion: instanceSchemaVersion(row), ...(slotId ? { slotId } : {}) }
    // `prose` projects into two components (an array); build() flattens it.
    return { block: { imageIds: block.imageIds, project: (value: Row, context: unknown, section?: number) => block.project(value, context as Context, section ?? index) as Row | null }, row, index, instance }
  })
}

type Section = ReturnType<typeof componentSections>[number]

export const pageV2Variant: V2Variant = {
  prepare: async (ctx, site, data) => {
    await preparePublicProfile(ctx, site, data)
    const composition = compositionOf(data)
    const effective = effectiveIndexes(resolveComposition({ pageId: composition?.page ?? null, sections: data.sections, template: composition?.template ?? null }))
    try {
      const hosts = hasExternalImages(data.sections, effective) ? await publishedImageHosts(ctx.req, ctx.db as unknown as DB, site) : []
      validateComponents(data.sections, true, { profile: componentProfile(data), effective, allowedImageHosts: hosts, historical: true })
    } catch { throw new PublicReadError(503) }
  },
  sections: componentSections,
  build: (data, { siteId, pathname, breadcrumbs, sections, context }) => {
    const seo = record(data.seo) ? data.seo : {}
    const body = context.rich(data.body)
    const intro = Array.isArray(body.children) && body.children.length ? [{ type: 'rich-text', body }] : []
    const composition = compositionOf(data)
    if (!composition) throw new PublicReadError(503)
    const projected = (sections as Section[]).flatMap(({ block, row, index, instance }) => {
      const value = block.project(row, context as never, index)
      return (Array.isArray(value) ? value : value ? [value] : []).map(component => ({ ...component, instance }))
    })
    const result: PublicPageV2 = {
      schemaVersion: 2, kind: 'page', siteId, pathname,
      title: requiredString(data.title), summary: requiredString(data.summary),
      seo: { title: requiredString(seo.title), description: requiredString(seo.description), indexIntent: seo.indexIntent === 'index' ? 'index' : 'noindex' },
      breadcrumbs: breadcrumbs.map(({ pathname: path, title }) => ({ pathname: path, title })),
      components: [...intro, ...projected] as PublicPageV2['components'],
      profile: projectPublicProfile(data, context),
      composition: { page: { id: composition.page, version: composition.version },
        template: composition.template ? { id: composition.template.id, version: composition.template.version, mode: composition.template.structure.mode } : null },
    }

    if (!isPublicPageV2(result)) throw new PublicReadError(503)
    return result
  },
}

export function readPublicPageV2(payload: Payload, siteId: string, pathname: string): Promise<PublicPageV2> {
  return publicSnapshot(payload, ctx => projectRoute(ctx, siteId, pathname, false, pageV2Variant)) as Promise<PublicPageV2>
}
