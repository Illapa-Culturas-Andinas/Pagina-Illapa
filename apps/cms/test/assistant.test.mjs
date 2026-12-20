// Asistente de contenidos: sesión que se reenvía al agente y esquema que se le describe.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { componentBlocks } from '../src/catalog/index.ts'
import { describeFields, describePages } from '../src/assistant/schema.ts'
import { sessionToken } from '../src/assistant/session.ts'

test('sessionToken toma el token de la cabecera o de la cookie de sesión', () => {
  assert.equal(sessionToken(new Headers({ Authorization: 'JWT abc.def' })), 'abc.def')
  assert.equal(sessionToken(new Headers({ Authorization: 'Bearer xyz' })), 'xyz')
  assert.equal(sessionToken(new Headers({ Cookie: 'a=1; payload-token=tok%3D; b=2' })), 'tok=')
  assert.equal(sessionToken(new Headers({ Cookie: 'cms-token=t' }), 'cms'), 't')
  assert.equal(sessionToken(new Headers({ Authorization: 'Basic abc' })), null)
  assert.equal(sessionToken(new Headers({ Cookie: 'payload-token=' })), null)
  assert.equal(sessionToken(new Headers()), null)
})

test('describeFields aplana la maquetación y describe textos, listas y grupos', () => {
  const label = { es: 'Título', en: 'Title', pt: 'Título' }
  const fields = describeFields([
    { type: 'ui', name: 'boton', admin: { components: {} } },
    {
      type: 'row',
      fields: [
        { type: 'text', name: 'title', label, required: true, maxLength: 70 },
        { type: 'text', name: 'tags', hasMany: true },
      ],
    },
    {
      type: 'tabs',
      tabs: [
        { label: 'Contenido', fields: [{ type: 'richText', name: 'body' }] },
        {
          name: 'seo',
          label: { es: 'SEO', en: 'SEO', pt: 'SEO' },
          fields: [{ type: 'textarea', name: 'description' }],
        },
      ],
    },
    { type: 'array', name: 'items', maxRows: 30, fields: [{ type: 'text', name: 'question', required: true }] },
    { type: 'upload', name: 'image', relationTo: 'media', required: true },
  ])
  assert.deepEqual(fields, [
    { name: 'title', type: 'text', label, required: true, maxLength: 70 },
    { name: 'tags', type: 'other' },
    { name: 'body', type: 'richText', label: undefined },
    {
      name: 'seo',
      type: 'group',
      label: { es: 'SEO', en: 'SEO', pt: 'SEO' },
      fields: [{ name: 'description', type: 'textarea', label: undefined }],
    },
    {
      name: 'items',
      type: 'array',
      label: undefined,
      maxRows: 30,
      fields: [{ name: 'question', type: 'text', label: undefined, required: true }],
    },
    { name: 'image', type: 'other', required: true },
  ])
})

test('describePages incluye todos los componentes del catálogo', () => {
  const schema = describePages([{ type: 'text', name: 'title' }], componentBlocks)
  assert.deepEqual(Object.keys(schema.components).sort(), componentBlocks.map(b => b.slug).sort())
  const faq = schema.components.faq
  assert.equal(faq.label?.es, 'Preguntas frecuentes')
  const items = faq.fields.find(f => f.name === 'items')
  assert.equal(items?.type, 'array')
  assert.deepEqual(
    items.fields.filter(f => f.type !== 'other').map(f => [f.name, f.required ?? false]),
    [
      ['question', true],
      ['answer', true],
    ],
  )
})
