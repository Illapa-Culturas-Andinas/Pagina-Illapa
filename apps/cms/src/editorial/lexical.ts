/** `section`: native position of the page component holding the reference.
 * `retained`: the component is not part of the effective composition (hidden,
 * retired or inactive): editorial data, checked for site and shape only. */
export type Reference = { collection: string; id: string; path: string; mediaUsage?: string; approvedMedia?: boolean; section?: number; retained?: boolean }
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const collections = ['tours', 'destinations', 'experiences', 'articles', 'pages']

/** Closed Lexical/Payload contract. Never interpret client HTML, CSS or URLs. */
export function validateLexical(value: unknown, path = 'body', complete = false): Reference[] {
  const fail = (): never => { throw new Error(`Contenido enriquecido inválido: ${path}`) }
  if (!record(value) || Object.keys(value).some(key => key !== 'root') || !record(value.root) || value.root.type !== 'root') fail()
  const refs: Reference[] = []
  let count = 0, meaningful = false
  const inline = ['text', 'linebreak', 'link']
  const blocks = ['paragraph', 'heading', 'quote', 'list']
  const common = ['type', 'version', 'children', 'direction', 'format', 'indent']
  const keys: Record<string, string[]> = {
    root: common, paragraph: [...common, 'textFormat', 'textStyle'], heading: [...common, 'tag'],
    quote: common, list: [...common, 'tag', 'listType', 'start'], listitem: [...common, 'value', 'checked'],
    text: ['type', 'version', 'text', 'format', 'detail', 'mode', 'style'], linebreak: ['type', 'version'],
    link: [...common, 'id', 'fields'],
  }
  const format = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2047
  function node(item: unknown, parent: string, location: string, depth: number) {
    if (!record(item) || ++count > 5000 || depth > 30 || typeof item.type !== 'string' || !keys[item.type]) fail()
    const current = item as Record<string, unknown>, type = String(current.type)
    if (Object.keys(current).some(key => !keys[type].includes(key)) || current.version !== (type === 'link' ? 3 : 1)) fail()
    const allowed = parent === '' ? ['root'] : parent === 'root' ? blocks : parent === 'list' ? ['listitem'] : parent === 'listitem' ? [...inline, 'list'] : parent === 'link' ? ['text', 'linebreak'] : inline
    if (!allowed.includes(type)) fail()
    if (current.direction !== undefined && ![null, 'ltr', 'rtl'].includes(current.direction as string | null) ||
      current.indent !== undefined && (typeof current.indent !== 'number' || !Number.isInteger(current.indent) || current.indent < 0 || current.indent > 20)) fail()
    if (type === 'text') {
      if (typeof current.text !== 'string' || current.text.length > 50000 || !format(current.format) || current.style !== '' ||
        !['normal', 'token', 'segmented'].includes(String(current.mode)) || ![0, 1, 2, 3].includes(Number(current.detail))) fail()
      if (String(current.text).trim()) meaningful = true
    } else if (type !== 'linebreak' && !['', 'left', 'start', 'center', 'right', 'end', 'justify'].includes(String(current.format))) fail()
    if (current.textFormat !== undefined && !format(current.textFormat) || current.textStyle !== undefined && current.textStyle !== '') fail()
    if (type === 'heading' && !['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(String(current.tag))) fail()
    if (type === 'list' && (current.tag !== (current.listType === 'number' ? 'ol' : 'ul') || !['number', 'bullet', 'check'].includes(String(current.listType)) || !Number.isSafeInteger(current.start) || Number(current.start) < 1)) fail()
    if (type === 'listitem' && (!Number.isSafeInteger(current.value) || Number(current.value) < 1 || current.checked !== undefined && typeof current.checked !== 'boolean')) fail()
    if (type === 'link') {
      const fields = current.fields
      if (!record(fields) || Object.keys(fields).some(key => !['doc', 'linkType', 'newTab'].includes(key)) || fields.linkType !== 'internal' || typeof fields.newTab !== 'boolean' ||
        !record(fields.doc) || Object.keys(fields.doc).some(key => !['relationTo', 'value'].includes(key)) || !collections.includes(String(fields.doc.relationTo)) ||
        !(typeof fields.doc.value === 'number' && Number.isSafeInteger(fields.doc.value) && fields.doc.value > 0 || typeof fields.doc.value === 'string' && /^[1-9]\d*$/.test(fields.doc.value)) ||
        current.id !== undefined && (typeof current.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(current.id))) fail()
      const doc = (fields as { doc: { relationTo: string; value: string | number } }).doc
      refs.push({ collection: doc.relationTo, id: String(doc.value), path: location })
    }
    if (type === 'text' || type === 'linebreak') { if (current.children !== undefined) fail(); return }
    if (!Array.isArray(current.children) || type === 'link' && !current.children.length) fail()
    ;(current.children as unknown[]).forEach((child, at) => node(child, type, `${location}.children.${at}`, depth + 1))
  }
  node((value as { root: unknown }).root, '', path + '.root', 0)
  if (complete && !meaningful) fail()
  return refs
}
