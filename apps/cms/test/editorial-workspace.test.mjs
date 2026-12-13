import assert from 'node:assert/strict'
import test from 'node:test'
import { APIError } from 'payload'
import { editorialFields } from '../src/collections/content/fields.ts'
import { clientField, serializeMediaChoice, workspace } from '../src/editorial/workspace.ts'

test('clientField preserves safe labels, descriptions, block descriptions and media constraints while stripping unsafe values', () => {
  const labeledField = clientField({ name: 'title', label: 'Nombre de marca', type: 'text', required: true })
  assert.equal(labeledField.label, 'Nombre de marca')
  assert.equal(labeledField.required, true)

  const categoryFields = editorialFields('categories').map(clientField)
  assert.deepEqual(categoryFields.find(field => field.name === 'image'), {
    name: 'image',
    type: 'relationship',
    required: false,
    relationTo: 'media',
    hasMany: undefined,
    mediaKind: 'image',
    approvedMedia: true,
  })

  const pageFields = editorialFields('pages').map(clientField)
  const mediaRefs = pageFields.find(field => field.name === 'mediaReferences')
  assert.equal(mediaRefs?.mediaUsageField, 'usage')
  const sections = pageFields.find(field => field.name === 'sections')
  const governedImage = sections?.blocks?.find(block => block.slug === 'governed-image')
  assert.equal(governedImage?.fields.find(field => field.name === 'image')?.mediaKind, 'image')

  const customField = {
    name: 'customDoc',
    type: 'relationship',
    relationTo: 'media',
    label: '  Documento adjunto  ',
    admin: {
      description: '  Seleccione un PDF vigente  ',
      components: { Label: () => null },
    },
    custom: {
      illapaMediaKind: 'document',
      illapaApprovedMedia: true,
      internalSecret: 'never-expose',
    },
  }
  assert.deepEqual(clientField(customField), {
    name: 'customDoc',
    type: 'relationship',
    required: false,
    label: 'Documento adjunto',
    description: 'Seleccione un PDF vigente',
    relationTo: 'media',
    hasMany: undefined,
    mediaKind: 'document',
    approvedMedia: true,
  })

  const unsafeField = {
    name: 'dynamic',
    type: 'select',
    label: () => 'fn',
    admin: { description: () => 'fn' },
    options: [{ label: { es: 'No string' }, value: 'safe-value' }, 'plain'],
    custom: { illapaMediaKind: 'video' },
  }
  assert.deepEqual(clientField(unsafeField), {
    name: 'dynamic',
    type: 'select',
    required: false,
    options: [{ label: 'safe-value', value: 'safe-value' }, 'plain'],
  })

  const blocksWithMeta = {
    name: 'blocksField',
    type: 'blocks',
    label: 'Bloques',
    admin: { description: 'Orden editable' },
    blocks: [{
      slug: 'pdf-guide',
      labels: { singular: 'Guía PDF', plural: 'Guías PDF' },
      custom: { description: 'Adjunta un PDF aprobado' },
      fields: [customField],
    }],
  }
  const serializedBlocks = clientField(blocksWithMeta)
  assert.equal(serializedBlocks.label, 'Bloques')
  assert.equal(serializedBlocks.description, 'Orden editable')
  assert.equal(serializedBlocks.blocks?.[0].label, 'Guía PDF')
  assert.equal(serializedBlocks.blocks?.[0].description, 'Adjunta un PDF aprobado')
})

test('serializeMediaChoice exposes safe label, description, kind and state without internal revision data', () => {
  assert.deepEqual(serializeMediaChoice({
    id: 12,
    title: '  Folleto Cusco  ',
    alt: '  Mapa PDF descargable  ',
    kind: 'document',
    state: 'published',
  }), {
    id: 12,
    title: 'Folleto Cusco',
    label: 'Folleto Cusco',
    description: 'Mapa PDF descargable',
    kind: 'document',
    state: 'published',
  })

  assert.deepEqual(serializeMediaChoice({
    id: 15,
    title: 'Portada',
    alt: '   ',
    kind: 'image',
    state: 'draft',
  }), {
    id: 15,
    title: 'Portada',
    label: 'Portada',
    kind: 'image',
    state: 'draft',
  })
})

test('workspace endpoint filters and projects safe media metadata within the permitted site', async () => {
  const executedQueries = []
  const req = {
    url: 'http://localhost/api/editorial/workspace?siteId=illapa-en&collection=pages',
    user: { id: 7, collection: 'users' },
    payload: {
      collections: {
        pages: {
          config: {
            slug: 'pages',
            fields: editorialFields('pages'),
            custom: {
              illapaEditorial: {
                workspace: { enabled: true, label: 'Páginas' },
                contentFields: ['title', 'mediaReferences', 'sections'],
              },
            },
          },
        },
        categories: {
          config: {
            slug: 'categories',
            fields: editorialFields('categories'),
            custom: {
              illapaEditorial: {
                workspace: { enabled: true, label: 'Categorías' },
                contentFields: ['title', 'image'],
              },
            },
          },
        },
      },
      find: async () => ({ docs: [], totalDocs: 0, totalPages: 1 }),
      db: {
        // ADR-007 §2.4 site profiles (no declarative definition in this fixture).
        drizzle: { execute: async () => ({ rows: [] }) },
        beginTransaction: async () => 'authority',
        commitTransaction: async () => {},
        rollbackTransaction: async () => {},
        sessions: { authority: { db: { execute: async query => {
          const statement = query.queryChunks.flatMap(chunk => chunk.value ?? []).join('')
          if (statement.includes('illapa_can_editorial')) return { rows: [{ allowed: true }] }
          if (statement.includes('illapa_site_capabilities')) return { rows: [{ id: 1, siteId: 'illapa-en', name: 'Illapa EN',
            status: 'active', primaryLocale: 'en', roles: ['editor'], capabilities: ['pages.read', 'media.read'] }] }
          return { rows: [] }
        } } } },
        pool: {
          query: async (sqlText, params) => {
            executedQueries.push({ sql: sqlText, params })
            if (sqlText.includes('FROM users WHERE id = $1')) return { rows: [{ id: 7 }] }
            if (sqlText.includes('FROM available_media m')) {
              const taxonomyOnly = params[2] === true
              const allRows = [
                { id: 1, title: 'Hero Cusco', alt: 'Vista andina', kind: 'image', state: 'published' },
                { id: 2, title: 'Guía PDF', alt: 'Itinerario oficial', kind: 'document', state: 'draft' },
              ]
              return { rows: taxonomyOnly ? [allRows[0]] : allRows }
            }
            return { rows: [] }
          },
        },
      },
    },
  }

  const pagesRes = await workspace(req)
  assert.equal(pagesRes.status, 200)
  const pagesPayload = await pagesRes.json()
  assert.deepEqual(pagesPayload.choices.media, [
    { id: 1, title: 'Hero Cusco', label: 'Hero Cusco', description: 'Vista andina', kind: 'image', state: 'published' },
    { id: 2, title: 'Guía PDF', label: 'Guía PDF', description: 'Itinerario oficial', kind: 'document', state: 'draft' },
  ])
  const mediaSql = executedQueries.find(entry => entry.sql.includes('FROM available_media m'))
  assert.ok(mediaSql)
  assert.match(mediaSql.sql, /l\.alt,\s*m\.kind,\s*m\.state/)
  assert.doesNotMatch(mediaSql.sql, /manifest|rights_evidence|source_url|revision/)
  assert.equal(pagesPayload.fields.find(f => f.name === 'mediaReferences')?.mediaUsageField, 'usage')
  assert.deepEqual(pagesPayload.profiles.map(profile => profile.key), ['generic', 'home', 'institutional', 'commercial-hub', 'library', 'tour', 'destination', 'experience', 'article', 'category-landing'])
  assert.ok(pagesPayload.profiles.find(profile => profile.key === 'tour').fields.some(field => field.name === 'itinerary' && field.type === 'array'))

  const choicesReq = {
    ...req,
    url: 'http://localhost/api/editorial/workspace?siteId=illapa-en&collection=categories&mode=choices&q=Hero',
  }
  const categoriesChoices = await (await workspace(choicesReq)).json()
  assert.deepEqual(categoriesChoices.choices.media, [
    { id: 1, title: 'Hero Cusco', label: 'Hero Cusco', description: 'Vista andina', kind: 'image', state: 'published' },
  ])

  const forbiddenReq = {
    ...req,
    url: 'http://localhost/api/editorial/workspace?siteId=other-site&collection=pages',
  }
  await assert.rejects(() => workspace(forbiddenReq), err => err instanceof APIError && err.status === 403)
})
