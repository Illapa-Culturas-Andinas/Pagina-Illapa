// Asistente en el formulario: en qué campos propone y qué se le cuenta de la página.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { explain, result } from '../src/admin/assistant/failure.ts'
import { canSuggest, lengthFor, pageContext } from '../src/admin/assistant/fields.ts'
import { messagesFor } from '../src/admin/shared/messages.ts'

test('propone solo en textos en prosa, con el largo que se lee en Google', () => {
  for (const path of ['title', 'excerpt', 'seo.title', 'components.3.items.0.answer']) assert.ok(canSuggest(path), path)
  for (const path of ['slug', 'path', 'components.0.cta.url', 'byline.author', 'components.2.items.0.quote', ''])
    assert.ok(!canSuggest(path), path)
  assert.deepEqual(['seo.title', 'seo.description', 'excerpt', 'title'].map(lengthFor), [60, 155, 300, undefined])
  assert.equal(lengthFor('components.1.badge'), 24)
})

test('cuenta de la página sus textos y datos, no el campo que se llena ni lo oculto', () => {
  const data = {
    title: 'Salkantay 5 días',
    slug: 'salkantay',
    site: 2,
    excerpt: '  ',
    components: [
      { blockType: 'tour-facts', id: 'a1', maxAltitude: '4630 m', days: 5 },
      { blockType: 'faq', hidden: true, items: [{ question: 'oculta' }] },
      {
        blockType: 'rich-text',
        body: { root: { children: [{ children: [{ text: 'Cruzamos' }, { text: 'el abra' }] }] } },
      },
    ],
    seo: { title: 'lo que escribo', description: 'Trek' },
  }
  assert.deepEqual(pageContext(data, 'seo.title'), [
    { label: 'title', text: 'Salkantay 5 días' },
    { label: 'tour-facts > maxAltitude', text: '4630 m' },
    { label: 'tour-facts > days', text: '5' },
    { label: 'rich-text > body', text: 'Cruzamos el abra' },
    { label: 'seo > description', text: 'Trek' },
  ])
  const long = { components: Array.from({ length: 90 }, () => ({ blockType: 'list', text: 'x'.repeat(900) })) }
  const context = pageContext(long, 'title')
  assert.equal(context.length, 40)
  assert.ok(context.every(field => field.text.length === 500))
})

test('explica por qué no respondió el asistente', async () => {
  const text = messagesFor('es')
  assert.equal(await result(Promise.resolve({ data: 'ok' })), 'ok')
  await assert.rejects(result(Promise.resolve({ error: { code: 'busy' } })), /^Error: busy$/)
  assert.equal(explain(new Error('assistant_credit'), text), text.assistantCredit)
  assert.equal(explain(new Error('otro'), text), text.assistantError)
  assert.equal(explain('x', text), text.assistantError)
})
