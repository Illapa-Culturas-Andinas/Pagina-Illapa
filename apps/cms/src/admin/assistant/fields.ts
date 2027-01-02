/**
 * Qué textos de una página puede proponer el asistente y qué se le cuenta de ella. Solo prosa: ni
 * enlaces, ni cifras, ni nombres, ni citas de clientes, que nadie debe inventar.
 */
const prose = new Set([
  'title',
  'heading',
  'kicker',
  'text',
  'summary',
  'description',
  'question',
  'answer',
  'caption',
  'badge',
  'excerpt',
  'label',
])
/** Datos que no son prosa pero de los que salen los hechos: precio, altitud, comidas, ruta… */
const facts = new Set([
  'route',
  'difficulty',
  'maxAltitude',
  'altitude',
  'groupSize',
  'days',
  'nights',
  'priceFrom',
  'currency',
  'accommodation',
  'meals',
  'destinations',
  'modality',
  'value',
  'cells',
])
const lastKey = (path: string) => path.split('.').at(-1) ?? ''

export const canSuggest = (path: string) => prose.has(lastKey(path))

/** Lo que se lee entero en Google es más corto que lo que admite el campo; el resumen tiene su tope. */
const lengths: Record<string, number> = { 'seo.title': 60, 'seo.description': 155, excerpt: 300 }
export const lengthFor = (path: string): number | undefined =>
  lengths[path] ?? (lastKey(path) === 'badge' ? 24 : undefined)

export type ContextField = { label: string; text: string }
/** Para un solo campo basta una idea de la página; para su SEO hace falta casi entera. */
const brief = { fields: 40, chars: 500 }

/** Texto de un campo enriquecido (Lexical), sin su formato. */
function plain(node: unknown): string {
  if (!node || typeof node !== 'object') return ''
  const { text, children } = node as { text?: unknown; children?: unknown }
  if (typeof text === 'string') return text
  return Array.isArray(children) ? children.map(plain).filter(Boolean).join(' ') : ''
}

/** Los textos y datos de la página, en su orden, sin el campo que se está llenando. */
export function pageContext(data: Record<string, unknown>, except: string | null, limit = brief): ContextField[] {
  const out: ContextField[] = []
  const visit = (value: unknown, path: string, label: string) => {
    if (out.length >= limit.fields || path === except || value === null || value === undefined) return
    if (Array.isArray(value)) return value.forEach((item, index) => visit(item, `${path}.${index}`, label))
    if (typeof value === 'object') {
      const record = value as Record<string, unknown>
      if (record.root) return add(label, plain(record.root))
      if (record.hidden === true) return
      const own = typeof record.blockType === 'string' ? record.blockType : label
      for (const [key, item] of Object.entries(record))
        visit(item, path ? `${path}.${key}` : key, [own, key].filter(Boolean).join(' > '))
      return
    }
    const key = lastKey(path)
    if (prose.has(key) || facts.has(key)) add(label, String(value))
  }
  const add = (label: string, text: string) => {
    const clean = text.trim()
    if (clean) out.push({ label: label.slice(0, 200), text: clean.slice(0, limit.chars) })
  }
  visit(data, '', '')
  return out
}
