import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isPublicPageV2 } from '../../../packages/contracts/public-page-v2.ts'

const require = createRequire(import.meta.url)
const Ajv2020 = require('ajv/dist/2020').default
const spec = JSON.parse(readFileSync(new URL('../../../packages/contracts/public-v2.openapi.json', import.meta.url), 'utf8'))
const image = { title: 'Machu Picchu', alt: 'Ciudadela', urls: { original: '/public/v1/image?x=1', card: '/public/v1/image?x=2', hero: '/public/v1/image?x=3' } }
const link = { pathname: '/destinos/cusco/', title: 'Cusco' }
const page = {
  schemaVersion: 2, kind: 'page', siteId: 'illapa-es', pathname: '/destinos/cusco/machu-picchu/', title: 'Machu Picchu', summary: 'Resumen',
  seo: { title: 'Machu Picchu', description: 'Descripción', indexIntent: 'noindex' }, breadcrumbs: [{ pathname: '/', title: 'Inicio' }, link],
  components: [
    { type: 'heading', level: 2, text: 'Cómo llegar' },
    { type: 'rich-text', body: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Hola', format: 0 }] }] } },
    { type: 'faq', items: [{ question: '¿Qué llevar?', answer: 'Agua' }] },
    { type: 'image', heading: 'Vista', image },
    { type: 'video', provider: 'youtube', videoId: 'dQw4w9WgXcQ', title: 'Vídeo' },
    { type: 'gallery', items: [{ image, caption: 'Pie' }] },
    { type: 'list', style: 'number', items: ['Uno'] },
    { type: 'links', items: [{ kind: 'internal', label: 'Cusco', target: link }, { kind: 'external', label: 'Perú', url: 'https://www.peru.travel/' }] },
    { type: 'itinerary', stages: [{ day: 1, title: 'Llegada', description: 'Traslado' }] },
    { type: 'table', caption: 'Horarios', columns: ['Día', 'Hora'], rows: [['Lunes', '06:00']] },
    { type: 'cta', heading: 'Reserve', label: 'Ver', target: link },
    { type: 'related-content', heading: 'Relacionado', items: [link] },
    { type: 'hero', heading: 'Portada', image },
  ],
}

function validator() {
  const ajv = new Ajv2020({ strict: false, allErrors: true })
  ajv.addKeyword('discriminator')
  for (const [name, schema] of Object.entries(spec.components.schemas)) ajv.addSchema(schema, `#/components/schemas/${name}`)
  return ajv.compile({ $ref: '#/components/schemas/PublicPageV2' })
}

test('the OpenAPI v2 schema and the runtime validator accept the same complete page', () => {
  assert.equal(isPublicPageV2(page), true)
  const validate = validator()
  assert.equal(validate(page), true, JSON.stringify(validate.errors))
  assert.deepEqual(spec.paths['/public/v2/page'].get.parameters.map(parameter => parameter.name), ['siteId', 'pathname'])
})

test('both reject the same contract violations', () => {
  const validate = validator()
  const broken = [
    { ...page, schemaVersion: 1 },
    { ...page, pathname: 'destinos/' },
    { ...page, components: [{ type: 'script', src: 'x' }] },
    { ...page, components: [{ type: 'video', provider: 'dailymotion', videoId: 'x', title: 't' }] },
    { ...page, components: [{ type: 'links', items: [{ kind: 'external', label: 'x', url: 'http://example.org/' }] }] },
    { ...page, components: [{ type: 'heading', level: 1, text: 'H1' }] },
    { ...page, seo: { ...page.seo, indexIntent: 'maybe' } },
  ]
  for (const value of broken) {
    assert.equal(isPublicPageV2(value), false, JSON.stringify(value).slice(0, 80))
    assert.equal(validate(value), false, JSON.stringify(value).slice(0, 80))
  }
})
