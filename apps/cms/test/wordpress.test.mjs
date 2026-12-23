import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrange } from '../src/collections/pages/composition.ts'
import { richText } from '../src/catalog/shared/richText.ts'
import { convert, missingWords, originalImage } from '../wordpress/convert.ts'
import { linker, locate, planImport } from '../wordpress/plan.ts'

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

test('los enlaces llevan a la página nueva: directa, en otro idioma o tras una redirección antigua', () => {
  const [{ warnings, blocks }] = planImport(snapshot, urls).sites.es.pages.filter(item => item.path.endsWith('/tipon/'))
  const found = blocks[0].body[0].children.filter(node => node.type === 'link').map(node => node.fields.url)
  assert.deepEqual(found, [
    '/blog/danzas/#hoy',
    'https://en.example/blog/dances/',
    '/blog/danzas/',
    '/nada/',
    'https://www.wikipedia.org/',
  ])
  assert.deepEqual(kinds(warnings), ['enlace-roto', 'enlace-quitado'])
  assert.deepEqual(linker(snapshot, 'es', urls)(`${uploads}/a.pdf`), { url: `${uploads}/a.pdf`, broken: true })
})

test('una plantilla sin componentes deja que cada página componga los suyos', () => {
  const own = [{ blockType: 'rich-text' }, { blockType: 'image' }]
  assert.deepEqual(arrange(own, []), own)
})
