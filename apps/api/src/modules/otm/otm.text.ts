/** Descripciones del OTM: llegan en HTML, a menudo pegado desde Word, y se entregan como texto. */

const named: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  iexcl: '¡',
  iquest: '¿',
  ordm: 'º',
  ordf: 'ª',
  deg: '°',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bull: '•',
  middot: '·',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
}
const marks: Record<string, string> = {
  acute: '\u0301',
  grave: '\u0300',
  circ: '\u0302',
  tilde: '\u0303',
  uml: '\u0308',
  cedil: '\u0327',
}

function entity(whole: string, code: string): string {
  if (code.startsWith('#')) {
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1))
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''
  }
  const accented = /^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i.exec(code)
  if (accented) return (accented[1]! + marks[accented[2]!.toLowerCase()]!).normalize('NFC')
  return named[code] ?? whole
}

/** Líneas con contenido de un fragmento de HTML, sin etiquetas. */
export function linesOf(html: string | null | undefined): string[] {
  return (
    (html ?? '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(style|script)\b[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/<(br|\/?(p|div|li|ul|ol|tr|h[1-6]))\b[^>]*>/gi, '\n')
      .replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, entity)
      .split('\n')
      .map(line => line.replace(/\s+/g, ' ').trim())
      // Sin una letra o un número no dice nada: en el OTM hay descripciones que son solo «.».
      .filter(line => /[\p{L}\p{N}]/u.test(line))
  )
}

const excludes = /^(no incluye|no incluido|não inclui|não incluso|not included|does not include|excludes)\s*(:|$)/i
const includes = /^(incluye|incluido|inclui|incluso|included|includes)\s*(:|$)/i
const bullet = /^[-–—•·*✓✔✗✘]\s*/u

/**
 * Separa el relato del día de las listas «Incluye» y «No incluye» que el OTM guarda en el mismo
 * texto. Solo cuenta como encabezado una línea que es eso o lo lleva seguido de dos puntos: «Incluye
 * una visita a…» sigue siendo relato.
 */
export function splitDescription(html: string | null | undefined) {
  const parts = { story: [] as string[], included: [] as string[], excluded: [] as string[] }
  let into: keyof typeof parts = 'story'
  for (const line of linesOf(html)) {
    const text = line.replace(bullet, '')
    const heading = excludes.exec(text) ?? includes.exec(text)
    if (heading) into = excludes.test(text) ? 'excluded' : 'included'
    const rest = heading ? text.slice(heading[0].length).trim() : into === 'story' ? line : text
    if (rest) parts[into].push(rest)
  }
  return { description: parts.story.join('\n'), included: parts.included, excluded: parts.excluded }
}
