import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { createLocalReq, getPayload, type CollectionSlug } from 'payload'
import config from '../src/payload.config'
import { editorialCommand } from '../src/editorial/workflow'
import { readPublicPageV2 } from '../src/public/v2'
import { readPublicContent } from '../src/public/v1'

/** TER-46 populated-database rehearsal, phase 1 (run BEFORE the TER-46/47
 * migrations exist in the schema): publishes free pages of the three market
 * sites through the real workflow as illapa_app and records their approved
 * fingerprints and public v1/v2 projections in TER46_BASELINE_OUT. Phase 2
 * (test/ter46-migration.integration.ts) restores this database, migrates it and
 * proves every page is still a free page with the same public output.
 * Disposable databases only; synthetic content. */
const out = process.env.TER46_BASELINE_OUT ?? ''
assert.ok(out, 'TER46_BASELINE_OUT is required')
assert.match(new URL(process.env.DATABASE_URL || '').pathname, /^\/illapa_disposable_[a-f0-9]{32}$/, 'disposable database required')
const payload = await getPayload({ config })
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
try {
  const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
  const person = async (name: string) => {
    const doc = (await payload.find({ collection: 'users', where: { email: { equals: `${prefix}-${name}@example.test` } }, overrideAccess: true, depth: 0, limit: 1 })).docs[0]
    assert.ok(doc, `seeded account ${name} required (test/unified-e2e-setup.ts)`)
    return { ...doc, collection: 'users' as const }
  }
  const editor = await person('editor'), reviewer = await person('reviewer'), publisher = await person('publisher')
  const call = async (user: typeof editor, slug: string, input: object) => {
    const fields = payload.collections[slug as CollectionSlug]?.config.custom?.illapaEditorial?.contentFields
    assert.ok(Array.isArray(fields))
    return editorialCommand(await createLocalReq({ user }, payload), slug, fields, input) as Promise<{ id: string; version: string }>
  }
  const step = (name: string, doc: { id: string; version: string }) => ({ action: name, id: doc.id, expectedVersion: doc.version })
  const publish = async (slug: string, doc: { id: string; version: string }) => {
    await call(editor, slug, step('submit', doc)); await call(reviewer, slug, step('approve', doc)); return call(publisher, slug, step('publish', doc))
  }
  const seo = (title: string) => ({ title, description: 'Descripción sintética de ' + title, indexIntent: 'noindex' })
  const pages: { siteId: string; pathname: string; v1: boolean }[] = []
  for (const [siteId, locale, faqs] of [['illapa-en', 'en', 1], ['illapa-es', 'es', 3], ['illapa-pt', 'pt', 2]] as const) {
    const free = await call(editor, 'pages', { action: 'create', siteId, content: {
      title: `Legado ${locale}`, summary: `Resumen ${locale}`, body: rich(`Intro ${locale}`), seo: seo(`Legado ${locale}`), pageKind: 'generic', slug: 'legado',
      sections: [
        { blockType: 'heading', level: '2', text: `Encabezado ${locale}` },
        { blockType: 'faq', items: Array.from({ length: faqs }, (_, at) => ({ question: `P${at + 1} ${locale}?`, answer: `R${at + 1} ${locale}` })) },
        { blockType: 'itinerary', stages: [{ day: 1, title: `Día uno ${locale}`, description: 'Llegada' }] },
        { blockType: 'table', caption: 'Tabla', columns: [{ label: 'A' }, { label: 'B' }], rows: [{ cells: [{ value: '1' }, { value: '2' }] }] },
        { blockType: 'links', items: [{ label: 'Perú', kind: 'external', url: 'https://www.peru.travel/' }] },
      ] } })
    await publish('pages', free)
    pages.push({ siteId, pathname: '/legado/', v1: false })
    // A v1-representable page (non-generic kind, v1 blocks only).
    const institutional = await call(editor, 'pages', { action: 'create', siteId, content: {
      title: `Institucional ${locale}`, summary: `Resumen ${locale}`, body: rich(`Cuerpo ${locale}`), seo: seo(`Institucional ${locale}`), pageKind: 'institutional', slug: 'institucional',
      sections: [{ blockType: 'prose', heading: `Prosa ${locale}`, body: rich(`Texto ${locale}`) }] } })
    await publish('pages', institutional)
    pages.push({ siteId, pathname: '/institucional/', v1: true })
  }
  const baseline = {
    revisions: (await payload.db.pool.query(`SELECT collection, document_id, version_id, content_hash FROM editorial_revisions ORDER BY collection, document_id, version_id`)).rows,
    pages: [] as { siteId: string; pathname: string; v2: unknown; v1: unknown }[],
  }
  for (const page of pages) {
    baseline.pages.push({ ...page, v2: await readPublicPageV2(payload, page.siteId, page.pathname),
      v1: page.v1 ? await readPublicContent(payload, page.siteId, page.pathname) : null })
  }
  writeFileSync(out, JSON.stringify(baseline, null, 2))
  console.log(`TER-46 baseline: ${pages.length} published pages and ${baseline.revisions.length} approved revisions recorded`)
} finally {
  await payload.destroy()
}
