import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrange } from '../src/collections/pages/composition.ts'
import { richText } from '../src/catalog/shared/richText.ts'
import { convert, missingWords, originalImage } from '../wordpress/convert.ts'
import { correct } from '../wordpress/corrections.ts'
import { builderPage } from '../wordpress/builder.ts'
import { homeOf } from '../wordpress/home.ts'
import { linker, locate, planImport, wholeSentence } from '../wordpress/plan.ts'
import { missingSites } from '../wordpress/sites.ts'
import { relink, resolver, translationKeys } from '../wordpress/relink.ts'
import { placeIn, withRoomFor } from '../wordpress/slots.ts'
import { tourOf } from '../wordpress/tour.ts'

const origin = 'https://old.example'
const same = href => ({ url: href })
const kinds = warnings => warnings.map(item => item.kind)
const uploads = `${origin}/wp-content/uploads/2026/08`

test('el texto conserva títulos, formato, enlaces y listas, y llega entero a la web', () => {
  const html = `
    <h2 class="wp-block-heading"><strong>¿Qué es?</strong></h2>
    <p>El <strong>cóndor <em>andino</em></strong> vuela.<br>Muy alto, <a href="/tours/" target="_blank">vea los tours</a>.</p>
    <h5>Menor</h5>
    <ul><li>Uno<ul><li>Dentro</li></ul></li><li>Dos</li></ul>
    <ol><li>Primero</li></ol>
    <blockquote><p>Cita</p></blockquote><p>&nbsp;</p>Texto suelto`
  const { blocks, warnings } = convert(html, same)
  assert.deepEqual(warnings, [])
  assert.equal(blocks.length, 1, 'el texto seguido es un solo componente')
  const body = richText({ root: { children: blocks[0].body } })
  assert.deepEqual(
    body.map(node => node.type),
    ['heading', 'paragraph', 'heading', 'list', 'list', 'quote', 'paragraph'],
  )
  assert.equal(body[2].level, 4, 'el contrato llega hasta h4')
  assert.deepEqual(body[1].children[1], { type: 'text', text: 'cóndor ', bold: true })
  assert.deepEqual(body[1].children[2], { type: 'text', text: 'andino', bold: true, italic: true })
  const link = body[1].children.find(node => node.type === 'link')
  assert.deepEqual([link.url, link.newTab], ['/tours/', true])
  assert.deepEqual(
    body[3].items.map(item => item[0].text),
    ['Uno', 'Dentro', 'Dos'],
  )
  assert.equal(body[4].ordered, true)
  assert.deepEqual(missingWords(html, blocks), [])
})

test('imágenes, tablas, vídeos y mapas pasan a su componente, en su sitio', () => {
  const image = (name, caption = '') =>
    `<figure><img src="${uploads}/${name}" alt="${name}">${caption && `<figcaption>${caption}</figcaption>`}</figure>`
  const { blocks, warnings } = convert(
    `<p>Antes</p>${image('foto-300x176.webp', 'Un <em>pie</em>')}<p>Después</p>
     <figure class="wp-block-gallery">${image('a.jpg')}${image('b.jpg')}</figure>
     <figure><table><tbody><tr><td><strong>Dato</strong></td><td></td></tr><tr><td>Peso</td><td>8 kg</td></tr></tbody></table></figure>
     <figure><iframe src="https://www.youtube.com/embed/abcdefghijk?feature=oembed" title="Vídeo"></iframe></figure>
     <iframe src="https://www.google.com/maps/embed?pb=!1m18!2d-72.54!3d-13.16"></iframe>
     <iframe src="https://maps.google.com/maps?q=machu%20picchu&t=&z=16"></iframe><script>x()</script>`,
    same,
  )
  assert.deepEqual(
    blocks.map(block => block.blockType),
    ['rich-text', 'image', 'rich-text', 'gallery', 'table', 'video', 'map'],
  )
  assert.deepEqual(blocks[1], {
    blockType: 'image',
    image: { url: `${uploads}/foto.webp`, alt: 'foto-300x176.webp' },
    caption: 'Un pie',
  })
  assert.deepEqual([blocks[4].columns, blocks[4].rows], [['Dato', '—'], [['Peso', '8 kg']]])
  assert.equal(blocks[5].url, 'https://www.youtube.com/embed/abcdefghijk')
  assert.deepEqual([blocks[6].latitude, blocks[6].longitude], [-13.16, -72.54])
  assert.deepEqual(kinds(warnings), ['mapa-sin-coordenadas', 'contenido-incrustado'])
  assert.equal(originalImage(`${uploads}/plano-2026.webp`), `${uploads}/plano-2026.webp`)
})

test('una página con demasiados componentes agrupa sus imágenes y lo avisa', () => {
  const html = Array.from(
    { length: 40 },
    (_, i) => `<p>P${i}</p><img src="${uploads}/${i}.jpg"><img src="${uploads}/${i}b.jpg">`,
  )
  assert.throws(() => convert(html.join(''), same), /tope es 60/)
  const { blocks, warnings } = convert(html.slice(0, 25).join(''), same)
  assert.equal(blocks.length, 50)
  assert.deepEqual(kinds(warnings), ['imagenes-agrupadas'])
})

const entry = (id, url, extra = {}) => ({
  id,
  type: 'post',
  locale: 'es',
  url: origin + url,
  title: `Título ${id}`,
  html: '<p>Hola</p>',
  publishedAt: '2026-01-02T03:04:05Z',
  translations: {},
  seo: { title: `SEO ${id}`, noindex: false },
  ...extra,
})
const snapshot = {
  origin,
  takenAt: '',
  entries: [
    entry(10, '/es/blog/danzas/', { translations: { es: 10, en: 7 } }),
    entry(7, '/blog/dances/', { locale: 'en', translations: { es: 10, en: 7 } }),
    entry(11, '/es/atractivos/cusco/'),
    entry(12, '/es/atractivos/cusco/tipon/', {
      html: `<p><a href="${origin}/es/blog/danzas/#hoy">a</a><a href="${origin}/blog/dances/">b</a><a href="/es/vieja/">c</a>
        <a href="/es/nada/">d</a><a href="https://www.wikipedia.org/">e</a><a href="javascript:x()">f</a></p>`,
    }),
    entry(13, '/es/nosotros/', { html: '' }),
    entry(14, '/es/', {}),
  ],
  sections: [{ url: `${origin}/es/blog/`, heading: 'Blog de viajes', description: 'Guías' }],
  redirects: [
    { from: '/es/vieja/', to: `${origin}/es/media/` },
    { from: '/es/media/', to: `${origin}/es/blog/danzas/` },
    { from: '/es/blog/danzas/', to: `${origin}/es/blog/danzas-2/` },
  ],
}
const urls = { en: 'https://en.example', es: 'https://es.example/', pt: 'https://pt.example' }

test('cada publicación conserva su ruta, sin el prefijo de idioma, y sus categorías salen de ella', () => {
  assert.deepEqual(locate(`${origin}/es/blog/x/`, origin), { locale: 'es', path: '/blog/x/' })
  assert.deepEqual(locate('https://www.old.example/', origin), { locale: 'en', path: '/' })
  assert.equal(locate('https://other.example/x/', origin), null)

  const { sites, pending } = planImport(snapshot, urls)
  assert.deepEqual(
    sites.es.categories.map(({ path, title, parent }) => [path, title, parent]),
    [
      ['/blog/', 'Blog de viajes', null],
      ['/atractivos/', 'Atractivos', null],
      ['/atractivos/cusco/', 'Título 11', '/atractivos/'],
    ],
  )
  const page = path => sites.es.pages.find(item => item.path === path)
  assert.deepEqual(
    [page('/atractivos/cusco/').categoryIndex, page('/atractivos/cusco/').category],
    [true, '/atractivos/cusco/'],
  )
  assert.equal(page('/blog/danzas/').translationKey, sites.en.pages[0].translationKey, 'misma página en otro idioma')
  assert.deepEqual(
    pending.map(item => item.path),
    ['/nosotros/', '/'],
  )
})

test('los enlaces llevan a la página nueva: directa, desde otro idioma o tras una redirección antigua', () => {
  const [{ warnings, blocks }] = planImport(snapshot, urls).sites.es.pages.filter(item => item.path.endsWith('/tipon/'))
  const found = blocks[0].body[0].children.filter(node => node.type === 'link').map(node => node.fields.url)
  assert.deepEqual(found, [
    '/blog/danzas/#hoy',
    '/blog/danzas/',
    '/blog/danzas/',
    '/nada/',
    'https://www.wikipedia.org/',
  ])
  assert.deepEqual(kinds(warnings), ['enlace-roto', 'enlace-quitado'])
  assert.deepEqual(linker(snapshot, 'es', urls)(`${uploads}/a.pdf`), { url: `${uploads}/a.pdf`, broken: true })
})

test('un texto que enlaza otro idioma lleva a la página del propio, si está traducida', () => {
  const translations = { es: 10, en: 7 }
  const danzas = {
    ...{ id: 10, type: 'post', locale: 'es', title: 'Danzas', publishedAt: '2026-01-01T00:00:00Z', translations },
    url: `${origin}/es/blog/danzas/`,
    html: `<p><a href="${origin}/blog/dances/">propia</a> <a href="${origin}/old/">movida</a>
      <a href="${origin}/blog/only/">sin traducir</a></p>`,
  }
  const dances = { ...danzas, id: 7, locale: 'en', url: `${origin}/blog/dances/`, html: '<p>Dances</p>' }
  const only = { ...dances, id: 8, url: `${origin}/blog/only/`, translations: { en: 8 } }
  const { sites } = planImport(
    {
      origin,
      takenAt: '',
      entries: [danzas, dances, only],
      sections: [],
      redirects: [{ from: '/old/', to: '/blog/dances/' }],
    },
    { en: 'https://en.example', es: 'https://es.example', pt: 'https://pt.example' },
  )
  const body = JSON.stringify(sites.es.pages[0].blocks)
  assert.equal(body.match(/"\/blog\/danzas\/"/g).length, 2, 'también si el enlace pasa por una redirección')
  assert.match(body, /https:\/\/en\.example\/blog\/only\//)
})

test('una plantilla sin componentes deja que cada página componga los suyos', () => {
  const own = [{ blockType: 'rich-text' }, { blockType: 'image' }]
  assert.deepEqual(arrange(own, []), own)
})

const text = value => `<div class="ct-text-block">${value}</div>`
const icon = (name, label, value) =>
  `<div><img class="ct-image" src="${uploads}/${name}.png"><div>${text(label)}${text(value)}</div></div>`
const day = (number, title, activity) => `<div>
  <div><div>${text(`<b>Día 0${number}</b>`)}${text(`<b>${title}.</b>`)}</div></div>
  <h3 class="ct-headline">${activity}</h3>
  <div><div class="oxy-rich-text"><p>Primero.</p><p>Después.</p></div></div>
  <div class="img_carousel"><img src="${uploads}/dia-${number}.webp" alt="Foto ${number}"></div>
  <div>${icon('almuerzo-naranja', 'Comidas', 'Desayuno')}${icon('altitud-naranja2', 'Altitud de Cusco', '3,400 msnm')}
  ${icon('transporte', 'Transporte', 'Compartido')}</div></div>`
const tourHtml = ({ price = '$1.320', days = 2 } = {}) => `<html><head></head><body><div class="ct-inner-content">
  <section><img src="${uploads}/portada-300x200.webp" alt="Portada"><h1>Tour de prueba</h1>
    <span class="ct-span">${days}</span><span class="ct-span">1,320</span></section>
  <section><span class="ct-headline">1 Noche</span><span class="ct-headline">Hasta 12 personas</span>
    <span class="ct-headline">4,200 m</span><span class="ct-headline">Moderado</span></section>
  <section id="section-40-8567"><div id="div_block-44-8567">
    <div class="navigation-tours">Menú</div>
    <div><h2>Detalles</h2><div class="oxy-rich-text"><p>Un <b>viaje</b>.</p></div>${text('Lugares')}${text('Cusco')}</div>
    <div><h3>Resumen</h3><div><div>${text('Día 01:')}${text('Llegada.')}</div><div>${text('Recogida.')}</div></div>
      <div><div>${text('Día 02:')}${text('Regreso.')}</div><div>${text('Vuelta.')}</div></div></div>
    <div><h2>Itinerario</h2>${day(1, 'Llegada', 'LLEGADA')}${day(2, 'Regreso', 'Último paseo')}</div>
    <div><h2>Incluye</h2><div>${text('Lo esencial.')}${icon('icon-incluye', 'Guía', 'En español.')}</div>
      <div><h2>No incluye</h2><div>${text('<b>Propinas</b> - opcionales')}</div><div>${text('¿Dudas?')}</div></div></div>
    <div><h2>Precio</h2><span class="price-value">${price}</span>
      <div class="tour-meta"><span><strong>Duración</strong> 2 día</span><span><strong>Ruta</strong> Cusco - Lima</span></div></div>
    <div><h2>Lugares</h2><img src="${uploads}/a.webp"><img src="${uploads}/a.webp"></div>
    <div><div class="oxy-tab-content"><p>Lleve su pasaporte.</p></div><div class="oxy-tab-content">
      <button class="pack-tab">Ropa<span>Abrigo</span></button>
      <div class="pack-content"><div class="pack-card"><p>Chaqueta</p></div></div></div></div>
    <div><h2>Preguntas</h2><div class="faq-item"><button class="faq-question"><span>¿Es difícil?</span></button>
      <div class="faq-answer"><p>No.</p></div></div></div>
  </div><div id="div_block-140-8567"><img src="${uploads}/asesor.webp">${text('Ana')}${text('Ventas')}</div></section>
  <div id="div_block-146-8567"><h2>Viajes relacionados</h2>${text('Otros viajes')}${text('Para usted.')}</div>
</div></body></html>`

test('una ficha de tour del constructor visual pasa a los componentes de la plantilla Tour', () => {
  const { blocks, warnings } = tourOf(tourHtml(), 'es', same)
  assert.deepEqual(warnings, [])
  const block = type => blocks.find(item => item.blockType === type)
  assert.deepEqual(block('hero').image, { url: `${uploads}/portada.webp`, alt: 'Portada' })
  assert.deepEqual(block('tour-facts'), {
    blockType: 'tour-facts',
    days: 2,
    nights: 1,
    priceFrom: 1320,
    currency: 'USD',
    groupSize: 'Hasta 12 personas',
    maxAltitude: '4,200 m',
    difficulty: 'Moderado',
    route: 'Cusco - Lima',
  })
  const [first, second] = block('itinerary').days
  assert.deepEqual(first, {
    title: 'Llegada',
    summary: 'Recogida.',
    description: 'Primero.\nDespués.\nTransporte: Compartido',
    meals: 'Desayuno',
    accommodation: undefined,
    altitude: 'Cusco 3,400 msnm',
    images: [{ url: `${uploads}/dia-1.webp`, alt: 'Foto 1' }],
  })
  assert.match(second.description, /^Último paseo\n/, 'la actividad se conserva si dice algo distinto del título')
  assert.deepEqual(block('includes').included, [{ text: 'Guía: En español.' }])
  assert.deepEqual(block('includes').excluded, [{ text: 'Propinas - opcionales' }, { text: '¿Dudas?' }])
  assert.equal(block('pricing').rows[0].price, 1320)
  assert.equal(block('gallery').images.length, 1, 'sin imágenes repetidas')
  assert.deepEqual(block('faq').items, [{ question: '¿Es difícil?', answer: 'No.' }])
  assert.equal(block('contact').advisorRole, 'Ventas')

  const slots = ['hero', 'tour-facts', 'rich-text'].map(component => ({ id: component, component }))
  const { blocks: placed, homeless } = placeIn(slots, blocks)
  assert.deepEqual(
    placed.map(item => item.slotId),
    ['hero', 'tour-facts', 'rich-text'],
  )
  assert.equal(homeless.filter(type => type === 'rich-text').length, 1, '«Antes de ir» necesita su propio hueco')
})

test('una plantilla anterior gana los huecos que faltan sin mover los suyos', () => {
  const rows = ['hero', 'faq', 'rich-text', 'gallery', 'contact'].map(component => ({
    id: `${component}-1`,
    component,
  }))
  const reference = ['hero', 'rich-text', 'list', 'gallery', 'rich-text', 'faq', 'contact']
  const pages = [['hero', 'rich-text', 'rich-text', 'faq'], ['hero', 'list'], ['stats']]
  const { slots, added } = withRoomFor(rows, reference, pages)
  assert.deepEqual(added, ['rich-text', 'list', 'stats'])
  assert.deepEqual(
    slots.map(slot => slot.id ?? `+${slot.component}`),
    ['hero-1', 'faq-1', 'rich-text-1', '+list', 'gallery-1', '+rich-text', 'contact-1', '+stats'],
  )
  assert.deepEqual(withRoomFor(rows, reference, [['hero']]), { slots: rows, added: [] })
  assert.deepEqual(withRoomFor([], reference, pages).added, [], 'sin huecos la página es libre')
})

test('un tour sin precio o con días que no cuadran se importa y se avisa', () => {
  const { blocks, warnings } = tourOf(tourHtml({ price: '$Fale conosco', days: 5 }), 'pt', same)
  assert.deepEqual(kinds(warnings), ['dias-no-coinciden', 'sin-precio'])
  assert.equal(blocks.find(item => item.blockType === 'tour-facts').days, 2, 'vale lo que cuenta el itinerario')
  assert.ok(!blocks.some(item => item.blockType === 'pricing'))
  assert.equal(tourOf('<p>Otra página</p>', 'es', same), null)
})

test('del resto de páginas del constructor queda el contenido, sin menús ni formularios', () => {
  const card = path => `<div><a href="${path}">Ver</a></div>`
  const page = builderPage(
    `<body><div class="ct-inner-content"><section><h1>Contacto</h1><nav class="rank-math-breadcrumb">Inicio</nav></section>
      <section><div>${text('Escríbanos')}<ol><li><p>Uno</p><p>Dos</p><p>${'Tres. '.repeat(60)}</p></li></ol>
      <ul><li><div>Valor</div><div>Detalle</div></li></ul><form>Nombre</form></div>
      <div><h2>Relacionados</h2><div class="oxy-dynamic-list">${card('/tours/a/')}${card('/tours/a/')}</div></div>
      </section><section>Pie</section></div></body>`,
    same,
  )
  assert.deepEqual([page.heading, page.cards, page.hasForm], ['Contacto', ['/tours/a/'], true])
  const body = richText({ root: { children: page.blocks[0].body } })
  assert.deepEqual(
    body.map(node => node.type),
    ['paragraph', 'paragraph', 'paragraph', 'paragraph', 'list'],
    'una lista de un solo elemento con todo el texto dentro no es una lista',
  )
  assert.deepEqual(kinds(page.warnings), [])
  assert.equal(builderPage('<body><div class="ct-inner-content"><h1>Vacía</h1></div></body>', same), null)
})

test('un listado se mantiene solo si muestra su propia categoría', () => {
  const list = links => `<body><div class="ct-inner-content"><section><h1>Tours</h1>${text('Elija el suyo.')}</section>
    <section><div class="oxy-dynamic-list">${links.map(link => `<a href="${origin}${link}">x</a>`).join('')}</div></section>
    </div></body>`
  const pages = {
    20: list(['/es/tours/cusco/a/']),
    21: list(['/es/tours/cusco/a/']),
    22: tourHtml(),
    23: '<body><div class="ct-inner-content"><section><p>Escriba su reclamo</p></section></div></body>',
  }
  const plan = planImport(
    {
      ...snapshot,
      entries: [
        entry(20, '/es/tours/', { html: '' }),
        entry(21, '/es/tours/cusco/', { html: '' }),
        entry(22, '/es/tours/cusco/a/', { html: '' }),
        entry(23, '/es/hoja-de-reclamos/', { html: '' }),
        entry(24, '/es/vacia/', { html: '' }),
      ],
    },
    urls,
    id => pages[id],
  )
  const page = path => plan.sites.es.pages.find(item => item.path === path)
  assert.deepEqual(
    plan.sites.es.pages.map(item => item.template),
    ['category', 'category', 'tour', 'claims'],
  )
  assert.deepEqual([page('/tours/').categoryIndex, page('/tours/').blocks[0].text], [true, 'Elija el suyo.'])
  const { source, category } = page('/tours/cusco/').blocks[1]
  assert.deepEqual([source, category], ['auto', '/tours/cusco/'])
  assert.deepEqual(
    plan.pending.map(item => item.path),
    ['/vacia/'],
  )
})

const homeHtml = tour => `<!doctype html><body>
  <section><a href="${origin}/tours/">Empresa</a><a href="${origin}/es/nada/">Rota</a><nav class="oxy-mega-menu">
    <div class="oxy-mega-dropdown"><a href="#x"><span class="oxy-mega-dropdown_link-text">TOURS A MACHU PICCHU</span></a>
      <a href="${tour}">Equis.</a><a href="${origin}/es/tours/">Ver todos</a></div></nav></section>
  <section class="sliderHome"><img src="${uploads}/portada.webp" alt="Portada"><h1>Descubre Perú</h1><p>Viajes.</p>
    <a class="btnHero" href="https://wa.example/1">CONTÁCTANOS</a></section>
  <section id="nextSeccion"><h2>Viaja con<span><br>Illapa</span></h2><div class="ct-text-block">Una agencia &amp; más.</div>
    <div id="div_block-43786-8560"><div><div class="ct-text-block">+10</div><div class="ct-text-block">Rutas</div></div></div>
    <div class="slide-track"><img src="${uploads}/iso.webp" alt="ISO"><img src="${uploads}/iso.webp" alt=""></div></section>
  <section id="section-15170-8560"><h2>Tours<span>Más vendidos</span></h2></section>
  <section id="section-19156-8560"><div class="oxy-dynamic-list"><a href="${tour}">Ver</a><a href="${tour}">Ver</a></div>
    <a href="${origin}/es/tours/">Ver todos →</a></section>
  <section><div><div><div class="ct-text-block">Socios</div><img src="${uploads}/ccmp2.jpg"><img src="${uploads}/adorno.png"></div></div></section>
  <section><a href="${tour}">Tour equis</a><a href="https://wa.me/1">+1</a><a href="${origin}/es/tours/">Guía</a></section>
</body>`

test('la portada pasa a sus componentes y enlaza las páginas de su propio mercado', () => {
  const entry = (id, locale, url, translations, html = '<p>Texto</p>') => ({
    ...{ id, type: 'page', locale, url: `${origin}${url}`, title: `P${id}`, html, publishedAt: '2026-01-01T00:00:00Z' },
    translations,
  })
  const tours = { en: 10, es: 11 }
  const snapshot = {
    ...{ origin, takenAt: '', sections: [], redirects: [] },
    entries: [
      entry(1, 'es', '/es/', { es: 1 }, ''),
      entry(2, 'pt', '/pt/', { pt: 2 }, ''),
      entry(10, 'en', '/tours/x/', tours),
      entry(11, 'es', '/es/tours/equis/', tours),
      entry(12, 'es', '/es/tours/', { en: 13, es: 12 }),
      entry(13, 'en', '/tours/', { en: 13, es: 12 }),
    ],
  }
  const urls = { en: 'https://en.example', es: 'https://es.example', pt: 'https://pt.example' }
  const plan = planImport(snapshot, urls, id => (id === 1 ? homeHtml(`${origin}/tours/x/`) : undefined))
  const home = plan.sites.es.pages.find(page => page.path === '/')
  assert.equal(home.template, 'home')
  assert.equal(home.category, null)
  const all = type => home.blocks.filter(block => block.blockType === type)
  assert.deepEqual(all('hero')[0].buttons, [{ label: 'Contáctanos', url: 'https://wa.example/1' }])
  assert.deepEqual([all('rich-text')[0].kicker, all('rich-text')[0].heading], ['Viaja con', 'Illapa'])
  assert.deepEqual(all('stats')[0].items[0], { value: '+10', label: 'Rutas', text: undefined, icon: 'travelers' })
  const [cards] = all('page-cards')
  assert.deepEqual(cards.pages, ['/tours/equis/'], 'la tarjeta en inglés lleva al tour en español, una sola vez')
  assert.deepEqual(cards.more, { label: 'Ver todos', url: '/tours/' })
  assert.deepEqual(
    all('logos').map(block => block.items.map(item => item.name)),
    [['ISO'], ['Cámara de Comercio de Mujeres Peruanas']],
  )
  assert.deepEqual(plan.sites.es.navigation, {
    menu: [{ label: 'Tours a Machu Picchu', url: '/tours/', children: [{ label: 'Equis', url: '/tours/equis/' }] }],
    secondaryMenu: [{ label: 'Empresa', url: '/tours/' }],
    footerColumns: [
      { title: 'Tours', links: [{ label: 'Tour equis', url: '/tours/equis/' }] },
      { title: 'Información útil', links: [{ label: 'Guía', url: '/tours/' }] },
    ],
  })
  assert.match(plan.pending.find(item => item.locale === 'pt').reason, /^portada sin la copia/)
  assert.equal(homeOf('<p>Otra página</p>', 'es', same), null)
})

test('las correcciones completan lo que falta en WordPress sin tocar el resto', () => {
  const entry = {
    id: 1,
    type: 'post',
    locale: 'es',
    url: `${origin}/es/a/`,
    title: 'A',
    html: `<p><a href="${origin}/viejo/">x</a> <a href="${origin}/otro/">y</a></p>
      <iframe src="https://maps.google.com/maps?q=laguna%20azul&#038;t=m&z=16"></iframe>
      <iframe src="https://maps.google.com/maps?q=sin+lugar&z=16"></iframe>`,
    publishedAt: '2026-01-01T00:00:00Z',
    translations: {},
  }
  const untouched = { ...entry, id: 2, locale: 'pt', url: `${origin}/pt/b/`, seo: { title: 'B', noindex: true } }
  const { entries, sections } = correct(
    {
      ...{ origin, takenAt: '', sections: [], redirects: [] },
      entries: [entry, untouched, { ...entry, id: 3, url: `${origin}/es/mapa/` }],
    },
    {
      skip: [`${origin}/es/mapa/`],
      seo: { [entry.url]: { description: 'Descripción' }, [`${origin}/es/blog/`]: { description: 'Blog' } },
      links: { es: { [`${origin}/viejo/`]: `${origin}/es/nuevo/` } },
      places: { 'laguna azul': [-13.4, -72.1] },
    },
  )
  assert.equal(entries.length, 2)
  assert.deepEqual(entries[0].seo, { title: 'A', noindex: false, description: 'Descripción' })
  assert.deepEqual(entries[1].seo, untouched.seo)
  assert.deepEqual(sections, [{ url: `${origin}/es/blog/`, description: 'Blog' }])
  assert.match(entries[1].html, /viejo/, 'los enlaces dependen del idioma de la página')
  const { blocks, warnings } = convert(entries[0].html, same)
  assert.match(JSON.stringify(blocks), /es\/nuevo.*\/otro\//)
  const map = blocks.find(block => block.blockType === 'map')
  assert.deepEqual([map.latitude, map.longitude], [-13.4, -72.1])
  assert.deepEqual(kinds(warnings), ['mapa-sin-coordenadas'])
})

test('una descripción cortada a media frase termina en una frase entera', () => {
  const first = 'La laguna Humantay es uno de los tesoros naturales más impresionantes de la región de Cusco.'
  assert.equal(wholeSentence(`${first} Esta laguna de aguas turquesas se encuentra ubicada en la`), first)
  assert.equal(wholeSentence('Descubre Cusco con nosotros'), 'Descubre Cusco con nosotros')
  const long = `${'Un recorrido por la historia de los Andes y '.repeat(3)}sus pueblos de la sier`
  assert.match(wholeSentence(long), /sus pueblos…$/)
})

test('solo se crean los sitios que faltan, y con una dirección válida', () => {
  const wanted = 'illapa-en=https://en.example illapa-es=https://es.example illapa-pt=https://pt.example'
  assert.deepEqual(missingSites(wanted, [{ siteId: 'illapa-en', locale: 'en' }]), [
    { siteId: 'illapa-es', locale: 'es', url: 'https://es.example' },
    { siteId: 'illapa-pt', locale: 'pt', url: 'https://pt.example' },
  ])
  assert.deepEqual(missingSites(undefined, []), [])
  // Ya hay un sitio en ese idioma, con otro nombre: no se crea un segundo.
  assert.deepEqual(missingSites('illapa-es=https://es.example', [{ siteId: 'peru-es', locale: 'es' }]), [])
  assert.throws(() => missingSites('illapa-fr=https://fr.example', []), /no válido/)
  assert.throws(() => missingSites('illapa-es=es.example', []), /no válido/)
})

test('las páginas que ya estaban se unen a las traídas siguiendo sus redirecciones', () => {
  const pages = [
    { id: 1, path: '/destinations/puno/' },
    { id: 2, path: '/inca-trail/', translationKey: 'wp-9' },
    { id: 3, path: '/blog/ceviche/', translationKey: 'wp-propia' },
  ]
  const resolve = resolver(pages, [
    { from: '/puno/', to: '/lake-titicaca/' },
    { from: '/lake-titicaca/', to: '/destinations/puno/#mapa' },
    { from: '/a/', to: '/b/' },
    { from: '/b/', to: '/a/' },
  ])
  assert.equal(resolve('/a/'), undefined, 'un bucle no cuelga')
  const planned = [
    { path: '/puno/', translationKey: 'wp-1' },
    { path: '/destinations/puno/', translationKey: 'wp-2' },
    { path: '/inca-trail/', translationKey: 'wp-3' },
    { path: '/blog/ceviche/', translationKey: 'wp-4' },
    { path: '/solo-ingles/', translationKey: 'wp-5' },
  ]
  const { keys, lost } = translationKeys(planned, resolve, new Set(['wp-1', 'wp-2', 'wp-3', 'wp-4', 'wp-9']))
  assert.deepEqual(
    [...keys],
    [
      [1, 'wp-2'],
      [3, 'wp-4'],
    ],
    'gana la que conserva su dirección',
  )
  assert.deepEqual(lost.toSorted(), ['/inca-trail/', '/puno/'], 'la que enlazó el equipo no cambia')
})

test('cambian las direcciones y los textos que solo eran una dirección', () => {
  const old = 'https://illapa.com/es/x/'
  const node = (text, url) => ({ text, children: [{ fields: { url } }, { href: '/y/' }], when: null })
  const { value, changed } = relink([node(`Vea ${old}`, old), node(old, '/x/')], url =>
    url === old ? { url: '/x/', title: 'Equis' } : undefined,
  )
  assert.equal(changed, 2)
  assert.deepEqual(value, [node(`Vea ${old}`, '/x/'), node('Equis', '/x/')])
})
