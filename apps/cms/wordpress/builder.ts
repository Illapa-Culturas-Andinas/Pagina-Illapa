import { parse, serialize } from 'parse5'
import { convert, missingWords, type Converted, type Links } from './convert.ts'
import { attribute, childrenOf, clean, find, hasClass, isElement, select, textOf, type Element } from './html.ts'

/**
 * Lee una página cualquiera hecha con el constructor visual (Oxygen): se queda con el contenido y quita
 * lo que la web nueva ya pone por su cuenta (migas, menús, iconos, formularios, logotipos). Función pura.
 */
export type BuilderPage = Converted & {
  /** Título visible (`h1`). */
  heading: string
  /** Direcciones de sus tarjetas: un listado enlaza otras páginas del sitio. */
  cards: string[]
  hasForm: boolean
}

const furniture = [
  'ct-fancy-icon',
  'oxy-pro-menu',
  'oxy-ou-ff-styler',
  'rank-math-breadcrumb',
  'tour-marquee',
  'botones',
  'sticky',
]
/** Socios y certificaciones: es la misma franja en todas las páginas y vive en la portada. */
const partners = 'section-804-180'

/** Las preguntas frecuentes son botones que abren su respuesta. */
const isQuestion = (node: Element) => /faq|question|pregunta/i.test(attribute(node, 'class') ?? '')

/** Dibujos que acompañan a un dato («Comidas», «Altitud»…): el dato queda, el dibujo no aporta contenido. */
const drawing =
  /chacana-separator|-naranja|-gris\.|\/(camita|senderismo|transporte|dormido|parada-de-bus|excursion)[.-]/i

const isFurniture = (node: Element) =>
  ['script', 'style', 'noscript', 'form', 'svg'].includes(node.tagName) ||
  furniture.some(name => hasClass(node, name)) ||
  [partners, 'whatsapp-reservar'].includes(attribute(node, 'id') ?? '') ||
  (node.tagName === 'button' && !isQuestion(node)) ||
  (node.tagName === 'img' && drawing.test(attribute(node, 'src') ?? ''))

function prune(node: Element, unwanted: (element: Element) => boolean) {
  node.childNodes = node.childNodes.filter(child => !isElement(child) || !unwanted(child))
  for (const child of node.childNodes) if (isElement(child)) prune(child, unwanted)
}

const parentOf = (node: Element) => node.parentNode as Element
const lengthOf = (node: Element) => clean(textOf(node)).length

/** El recuadro de una lista de tarjetas: ella y, si lo tiene, su título; nunca el contenido que la acompaña. */
function boxOf(list: Element, content: Element): Element {
  const titleLength = 300
  let box = list
  while (parentOf(box) !== content && lengthOf(parentOf(box)) - lengthOf(list) < titleLength) box = parentOf(box)
  return box
}

/** Quita un nodo y todo lo que va detrás de él en la página. */
function cutFrom(node: Element, content: Element) {
  for (let inner = node; inner !== content; inner = parentOf(inner)) {
    const siblings = parentOf(inner).childNodes
    siblings.splice(siblings.indexOf(inner) + (inner === node ? 0 : 1))
  }
}

/** Contenido de la página, o `null` si está vacía o no la hizo el constructor. */
export function builderPage(html: string, links: Links): BuilderPage | null {
  let content = select(parse(html), node => hasClass(node, 'ct-inner-content'))[0]
  for (let inner = content; inner; inner = select(inner, node => hasClass(node, 'ct-inner-content'))[0]) content = inner
  if (!content) return null
  const hasForm = find(content, ['form']).length > 0
  prune(content, isFurniture)

  for (const question of find(content, ['button'])) question.tagName = question.nodeName = 'h3'

  const cards: string[] = []
  for (const list of select(content, node => hasClass(node, 'oxy-dynamic-list'))) {
    const found = find(list, ['a'])
      .flatMap(link => links(attribute(link, 'href') ?? '') ?? [])
      .flatMap(target => (!target.broken && target.url.startsWith('/') ? [target.url] : []))
    cards.push(...found)
    // Con tarjetas, la lista cierra la página: su recuadro y lo que le sigue son navegación. Vacía, sobra solo el recuadro.
    if (found.length) cutFrom(boxOf(list, content), content)
    else prune(content, node => node === list.parentNode)
  }

  const [title, ...others] = find(content, ['h1'])
  const heading = title ? clean(textOf(title)) : ''
  for (const other of others) other.tagName = other.nodeName = 'h2'
  prune(content, node => node === title)
  if (!clean(childrenOf(content).map(textOf).join('')) && !find(content, ['img']).length && !cards.length) return null
  const body = serialize(content)
  const { blocks, warnings } = convert(body, links)
  const missing = missingWords(body, blocks)
  if (missing.length) warnings.push({ kind: 'texto-perdido', detail: missing.slice(0, 40).join(' ') })
  return { blocks, warnings, heading, cards: [...new Set(cards)], hasForm }
}
