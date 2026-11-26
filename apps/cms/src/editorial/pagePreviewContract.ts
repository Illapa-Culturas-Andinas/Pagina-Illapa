export type PagePreviewDiagnostic = {
  code: 'invalid-content' | 'link-unavailable' | 'link-unpublished' | 'media-unavailable' | 'media-withdrawn'
  message: string
}

export type PagePreviewLink = {
  collection: string
  id: string
  title: string
  pathname: string | null
}

export type PagePreviewImage = {
  title: string
  alt: string
  url: string
}

export type PagePreviewRichNode =
  | { type: 'text'; text: string; bold: boolean; italic: boolean }
  | { type: 'linebreak' }
  | { type: 'link'; target: PagePreviewLink | null; children: PagePreviewRichNode[] }
  | { type: 'paragraph'; children: PagePreviewRichNode[] }
  | { type: 'heading'; tag: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'; children: PagePreviewRichNode[] }
  | { type: 'quote'; children: PagePreviewRichNode[] }
  | { type: 'list'; tag: 'ol' | 'ul'; children: PagePreviewRichNode[] }
  | { type: 'listitem'; children: PagePreviewRichNode[] }

type Block = {
  index: number
  heading: string
  diagnostics: PagePreviewDiagnostic[]
}

export type PagePreviewBlock = Block & (
  | { type: 'prose'; body: PagePreviewRichNode[] }
  | { type: 'selection'; items: { target: PagePreviewLink | null }[] }
  | { type: 'governed-image'; image: PagePreviewImage | null }
  | { type: 'hero'; text: string; image: PagePreviewImage | null }
  | { type: 'cta'; text: string; label: string; target: PagePreviewLink | null }
  | { type: 'gallery'; items: { image: PagePreviewImage | null; caption: string }[] }
)

export type PagePreview = {
  siteId: string
  id: string
  version: string
  state: string
  title: string
  pageKind: string
  sections: PagePreviewBlock[]
}

const headingTags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const privateImage = (value: unknown) => value === null ||
  object(value) && typeof value.url === 'string' && /^\/assets\/[0-9a-f-]{36}\/card\?preview=1$/.test(value.url)

function richNode(value: unknown): boolean {
  if (!object(value)) return false
  if (value.type === 'text') return typeof value.text === 'string'
  if (value.type === 'linebreak') return true
  if (!['link', 'paragraph', 'heading', 'quote', 'list', 'listitem'].includes(String(value.type))) return false
  if (value.type === 'heading' && !headingTags.includes(String(value.tag))) return false
  if (value.type === 'list' && value.tag !== 'ol' && value.tag !== 'ul') return false
  return Array.isArray(value.children) && value.children.every(richNode)
}

function blockContent(block: Record<string, unknown>) {
  if (block.type === 'prose') return Array.isArray(block.body) && block.body.every(richNode)
  if (block.type === 'selection') return Array.isArray(block.items) && block.items.every(object)
  if (block.type === 'gallery') return Array.isArray(block.items) && block.items.every(item => object(item) && privateImage(item.image))
  if (block.type === 'governed-image' || block.type === 'hero') return privateImage(block.image)
  return typeof block.label === 'string'
}

/** Boundary check before rendering a server response in the client. */
export function isPagePreview(value: unknown): value is PagePreview {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const data = value as Record<string, unknown>
  const types = new Set(['prose', 'selection', 'governed-image', 'hero', 'cta', 'gallery'])
  return ['siteId', 'id', 'version', 'state', 'title', 'pageKind'].every(key => typeof data[key] === 'string') &&
    Array.isArray(data.sections) && data.sections.every(row => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return false
      const block = row as Record<string, unknown>
      return typeof block.index === 'number' && Number.isInteger(block.index) && typeof block.heading === 'string' &&
        typeof block.type === 'string' && types.has(block.type) && Array.isArray(block.diagnostics) && blockContent(block)
    })
}
