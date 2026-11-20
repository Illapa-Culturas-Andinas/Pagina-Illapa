export const text = (value, format = 0) => ({ type: 'text', version: 1, text: value, format, detail: 0, mode: 'normal', style: '' })
export const element = (type, children, extra = {}) => ({ type, version: 1, direction: null, format: '', indent: 0, children, ...extra })
export function structuredBody(id) {
  return { root: element('root', [
    element('heading', [text('Heading two')], { tag: 'h2' }),
    element('heading', [text('Heading three')], { tag: 'h3' }),
    element('list', [element('listitem', [text('Ordered item')], { value: 1 })], { tag: 'ol', listType: 'number', start: 1 }),
    element('list', [element('listitem', [text('Bullet item')], { value: 1 })], { tag: 'ul', listType: 'bullet', start: 1 }),
    element('quote', [text('A quotation')]),
    element('paragraph', [text('Bold', 1), text(' and italic', 2)]),
    element('paragraph', [element('link', [text('Internal identity link')], { version: 3, id: 'fixtureLink', fields: { linkType: 'internal', newTab: false, doc: { relationTo: 'pages', value: id } } })]),
    element('paragraph', [text('Editable paragraph')]),
  ]) }
}
