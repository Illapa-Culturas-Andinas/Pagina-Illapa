import assert from 'node:assert/strict'
import test from 'node:test'
import { covers, issuesOf, kindOf, questionsPlace, seoRequest, withQuestions } from '../src/admin/seo/review.ts'
import { seoTexts } from '../src/admin/seo/texts.ts'

test('la búsqueda principal se reconoce sin tildes, en otro orden y sin palabras cortas', () => {
  assert.ok(covers('Cómo llegar a Machu Picchu desde Cusco', 'como llegar machu picchu'))
  assert.ok(covers('Tours en el Cusco', 'tours de cusco'))
  assert.ok(covers('Trek de 5 días', 'trek 5 dias') && !covers('Trek de 4 días', 'trek 5 dias'))
  assert.ok(!covers('Machu', 'machu picchu') && !covers('algo', '') && !covers(null, null))
})

test('tipo de página: por su plantilla o por la sección de lo traído de WordPress', () => {
  assert.equal(kindOf('tour', '/tours/trekking/salkantay/'), 'tour')
  assert.equal(kindOf('article', '/blog/enchufes/'), 'blog')
  assert.equal(kindOf('article', '/cusco/qoricancha/'), 'destination')
  assert.equal(kindOf(null, '/contacto/'), 'other')
  assert.equal(kindOf(undefined, null), 'other')
})

test('qué le falta a una página, según lo que es', () => {
  const faq = { blockType: 'faq', items: [{}] }
  const good = { title: 'Qoricancha', excerpt: 'x'.repeat(100), byline: { author: 'Ana' }, components: [faq] }
  assert.deepEqual(issuesOf(good, 'blog'), [])
  assert.deepEqual(issuesOf({ title: 'Contacto' }, 'other'), ['description'])
  assert.deepEqual(issuesOf({ ...good, byline: null }, 'tour'), [], 'un tour no se firma')
  const long = { ...good, seo: { title: 'x'.repeat(61), description: 'x'.repeat(161) }, byline: {} }
  assert.deepEqual(issuesOf(long, 'destination'), ['title', 'description', 'author'])
  assert.deepEqual(issuesOf({ ...good, components: [{ ...faq, hidden: true }] }, 'blog'), ['faq'])
  assert.deepEqual(issuesOf({ ...good, components: [{ ...faq, items: [] }] }, 'blog'), ['faq'])
  assert.deepEqual(issuesOf({ seo: { noindex: true } }, 'blog'), [], 'oculta a Google')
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
    assert.ok(text.details.title(0) && text.details.faq() && text.details.author())
    assert.notEqual(text.saved(1), text.saved(2))
    assert.ok(text.selected(1) && text.selected(2) && text.select('x').includes('x'))
    assert.ok(text.characters(5, 60) && text.propose(10) && text.pages(1, 25, 90).includes('90'))
  }
  assert.equal(seoTexts('fr'), seoTexts('es'))
})
