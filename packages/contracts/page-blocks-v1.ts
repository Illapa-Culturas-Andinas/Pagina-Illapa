/** Published page projection for a future reader. IDs are scoped to its site. */
export type ContentReferenceV1 = {
  relationTo: 'tours' | 'destinations' | 'experiences' | 'articles' | 'pages'
  value: number
}

type Layout = {
  version: 1
  format: '' | 'left' | 'right' | 'center' | 'start' | 'end' | 'justify'
  indent?: number
  direction?: 'ltr' | 'rtl' | null
}
type Text = { type: 'text'; version: 1; text: string; format: number; detail: number; mode: 'normal' | 'token' | 'segmented'; style: '' }
type Break = { type: 'linebreak'; version: 1 }
type Inline = Text | Break | (Omit<Layout, 'version'> & {
  type: 'link'
  version: 3
  fields: { linkType: 'internal'; newTab: boolean; doc: ContentReferenceV1 }
  children: (Text | Break)[]
})
type List = Layout & ({ tag: 'ol'; listType: 'number' } | { tag: 'ul'; listType: 'bullet' | 'check' }) & {
  type: 'list'
  start: number
  children: (Layout & { type: 'listitem'; value: number; checked?: boolean; children: (Inline | List)[] })[]
}
type Paragraph = Layout & { type: 'paragraph'; textFormat?: number; textStyle?: ''; children: Inline[] }
type Heading = Layout & { type: 'heading'; tag: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'; children: Inline[] }
type Quote = Layout & { type: 'quote'; children: Inline[] }
export type ProseBodyV1 = { root: Layout & { type: 'root'; children: (Paragraph | Heading | Quote | List)[] } }

export type PageBlockV1 =
  | { blockType: 'prose'; heading: string; body: ProseBodyV1 }
  | { blockType: 'selection'; heading: string; items: ContentReferenceV1[] }
  | { blockType: 'governed-image'; heading: string; image: number }
  | { blockType: 'hero'; heading: string; text?: string | null; image: number }
  | { blockType: 'cta'; heading: string; text?: string | null; label: string; target: ContentReferenceV1 }
  | { blockType: 'gallery'; heading: string; items: { image: number; caption?: string | null }[] }

export type PageBlocksV1 = { version: 1; sections: PageBlockV1[] }
