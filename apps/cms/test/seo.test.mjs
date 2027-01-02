import assert from 'node:assert/strict'
import test from 'node:test'
import { covers, issuesOf, kindOf, questionsPlace, seoRequest, withQuestions } from '../src/admin/seo/review.ts'
import { linkedPaths, linkIdeas, ownPath, twins } from '../src/admin/seo/links.ts'
import { seoTexts } from '../src/admin/seo/texts.ts'

test('la búsqueda principal se reconoce sin tildes, en otro orden y sin palabras cortas', () => {
  assert.ok(covers('Cómo llegar a Machu Picchu desde Cusco', 'como llegar machu picchu'))
  assert.ok(covers('Tours en el Cusco', 'tours de cusco'))
  assert.ok(covers('Trek de 5 días', 'trek 5 dias') && !covers('Trek de 4 días', 'trek 5 dias'))
  assert.ok(covers('Fiestas en Cusco', 'fiestas del cusco'))
  assert.ok(!covers('Machu', 'machu picchu') && !covers('algo', '') && !covers(null, null))
})

test('tipo de página: por su plantilla o por la sección de lo traído de WordPress', () => {
  assert.equal(kindOf('tour', '/tours/trekking/salkantay/'), 'tour')
  assert.equal(kindOf('article', '/blog/enchufes/'), 'blog')
  assert.equal(kindOf('article', '/cusco/qoricancha/'), 'destination')
  assert.equal(kindOf(null, '/contacto/'), 'other')
  assert.equal(kindOf(undefined, null), 'other')
})

test('qué le falta a una página, según lo que es y lo que la rodea', () => {
  const faq = { blockType: 'faq', items: [{}] }
  const fine = { repeated: false, rival: false, links: 1, broken: 0 }
  const alone = { ...fine, links: 0 }
  const good = { title: 'Qoricancha', excerpt: 'x'.repeat(100), components: [faq] }
  assert.deepEqual(issuesOf(good, 'blog', fine), [], 'la firma no cuenta como pendiente')
  assert.deepEqual(issuesOf({ title: 'Contacto' }, 'other', alone), ['description'])
  assert.deepEqual(issuesOf(good, 'tour', alone), [], 'un tour ya lleva sus tarjetas')
  const long = { ...good, seo: { title: 'x'.repeat(61), description: 'x'.repeat(161) } }
  assert.deepEqual(issuesOf(long, 'destination', alone), ['title', 'description', 'links'])
  assert.deepEqual(issuesOf(good, 'blog', { repeated: true, rival: true, links: 2, broken: 1 }), [
    'repeated',
    'rival',
    'broken',
  ])
  assert.deepEqual(issuesOf({ ...good, components: [{ ...faq, hidden: true }] }, 'blog', fine), ['faq'])
  assert.deepEqual(issuesOf({ ...good, components: [{ ...faq, items: [] }] }, 'blog', fine), ['faq'])
  const hidden = { seo: { noindex: true } }
  assert.deepEqual(issuesOf(hidden, 'blog', alone), [], 'oculta a Google')
  assert.deepEqual(issuesOf(hidden, 'blog', { ...alone, broken: 2 }), ['broken'], 'quien la visita sí los sufre')
})

test('enlaces de una página: solo los que llevan a su propio sitio', () => {
  const site = 'https://es.ejemplo.com'
  assert.equal(ownPath('/tours/cusco?x=1#precio', site), '/tours/cusco/')
  assert.equal(ownPath('https://es.ejemplo.com/Viejo.pdf', site), '/Viejo.pdf/')
  for (const out of ['https://otro.com/a/', '//otro.com', '#precio', 'mailto:a@b.co', '', 'hola'])
    assert.equal(ownPath(out, site), null, out)
  const link = url => ({ type: 'link', fields: { url }, children: [] })
  const blocks = [
    { blockType: 'rich-text', body: { root: { children: [link('/a/'), link('/a/'), link('https://otro.com')] } } },
    { blockType: 'cta', button: { label: 'Ver', url: '/b/' } },
    { blockType: 'campaigns', items: [{ primaryUrl: '/c/' }] },
    { blockType: 'cta', hidden: true, button: { url: '/oculto/' } },
  ]
  assert.deepEqual(linkedPaths(blocks, site), ['/a/', '/b/', '/c/'])
  assert.deepEqual(linkedPaths(null, site), [])
})

test('páginas de las que habla un texto: primero las más concretas', () => {
  const pages = ['Cusco', 'Salkantay', 'Puno', 'Tours en Cusco', 'Guía de viaje a Arequipa'].map((title, id) => ({
    id,
    title,
    path: `/${id}/`,
  }))
  const names = text => linkIdeas(text, pages).map(page => page.title)
  assert.deepEqual(names('El SALKANTAY sale de Cusco'), ['Salkantay', 'Cusco'])
  assert.deepEqual(names('Una guía de viaje'), [], 'palabras sueltas no bastan')
  assert.deepEqual(
    linkIdeas('dónde dormir en la laguna', [{ id: 9, title: 'X', path: '/x/', keyword: 'dormir laguna' }]).length,
    1,
    'manda la búsqueda principal',
  )
  assert.ok(
    linkIdeas(
      'cusco',
      Array.from({ length: 20 }, (_, id) => ({ id, title: 'Cusco', path: '/' })),
    ).length <= 6,
  )
})

test('páginas que se pisan en Google', () => {
  const page = (id, seo, title = `Página ${id}`) => ({ id, title, seo })
  const same = twins([
    page(1, { keyword: 'tours en cusco', title: 'Tours Cusco' }),
    page(2, { keyword: 'Tours del Cusco' }, 'Tours Cusco'),
    page(3, { keyword: 'Cusco tours', title: 'Tours Cusco', noindex: true }),
    page(4, { description: 'Igual.' }),
    page(5, { description: 'igual' }),
    page(6, {}),
  ])
  const ids = (id, key) => same.get(id)[key].map(other => other.id)
  assert.deepEqual([ids(1, 'repeated'), ids(1, 'rivals')], [[2], [2]])
  assert.deepEqual([ids(4, 'repeated'), ids(4, 'rivals')], [[5], []], 'sin búsqueda no compite')
  assert.deepEqual(ids(6, 'repeated'), [], 'un vacío no se repite')
  assert.equal(same.has(3), false, 'oculta a Google')
})

test('las preguntas van a su bloque o, si no hay, a uno nuevo antes del cierre', () => {
  const ask = [{ question: '¿?', answer: 'Sí' }]
  const free = { heading: 'Preguntas', fixed: false }
  const text = { blockType: 'rich-text' }
  const end = { blockType: 'contact' }
  const own = { blockType: 'faq', id: 'a', items: [{ id: '1' }] }
  assert.deepEqual(questionsPlace([]), { index: 0, isNew: true })
  assert.deepEqual(withQuestions([text, own, end], ask, { ...free, fixed: true }), [
    text,
    { ...own, items: [{ id: '1' }, ...ask] },
    end,
  ])
  const added = { blockType: 'faq', heading: 'Preguntas', items: ask }
  assert.deepEqual(withQuestions([text, end], ask, free), [text, added, end])
  assert.deepEqual(withQuestions([{ ...own, hidden: true }], ask, free)[1], added, 'lo oculto no se toca')
  assert.equal(withQuestions([text], ask, { ...free, fixed: true }), null, 'la plantilla quitaría el bloque')
})

test('al asistente le llega la página casi entera, las notas y la búsqueda elegida, con un tope', () => {
  const options = { language: 'pt', panelLanguage: 'es', pageId: 7 }
  const text = value => ({ blockType: 'rich-text', body: { root: { children: [{ text: value }] } } })
  const data = { title: 'Puno', seo: { keyword: 'o que fazer em puno' }, teamNotes: 'Hace frío' }
  const body = seoRequest({ ...data, components: [text('x'.repeat(9000))] }, options)
  assert.deepEqual([body.keyword, body.notes, body.pageId], ['o que fazer em puno', 'Hace frío', 7])
  assert.equal(body.context[1].text.length, 4000)
  const huge = seoRequest({ ...data, components: Array.from({ length: 30 }, () => text('x'.repeat(4000))) }, options)
  assert.equal(
    huge.context.reduce((sum, item) => sum + item.text.length, 0),
    40_000,
  )
  assert.equal(seoRequest({ teamNotes: 'x' }, { ...options, pageId: null }), null, 'sin contenido no se pide')
})

test('textos en los tres idiomas del panel', () => {
  for (const language of ['es', 'en', 'pt']) {
    const text = seoTexts(language)
    assert.match(text.details.title(78), /78/)
    assert.notEqual(text.details.description(0), text.details.description(20))
    assert.ok(text.details.title(0) && text.details.faq() && text.details.links())
    assert.ok([text.details.repeated, text.details.rival, text.details.broken].every(say => say('/x/').includes('/x/')))
    assert.equal(new Set([0, 1, 2].map(text.linkedFrom)).size, 3)
    assert.ok(text.selected(1) && text.selected(2) && text.select('x').includes('x'))
    assert.ok(text.characters(5, 60) && text.propose(10) && text.pages(1, 25, 90).includes('90'))
  }
  assert.equal(seoTexts('fr'), seoTexts('es'))
})
