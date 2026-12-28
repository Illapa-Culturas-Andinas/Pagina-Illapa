import type { Component, RichTextNode } from '@platform/contracts/content'
import { fold } from './fold.ts'

export type Heading = { id: string; label: string }

/** Ancla y texto de un título del editor. */
export function headingOf(node: Extract<RichTextNode, { type: 'heading' }>): Heading {
  const label = node.children.map(child => (child.type === 'text' ? child.text : '')).join('')
  return {
    id: fold(label)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, ''),
    label,
  }
}

/** Con menos secciones que estas, un índice estorba más de lo que ayuda. */
const enough = 4

/** Índice de un artículo largo, como una guía pilar: los títulos principales de sus textos. */
export function contentsOf(components: Component[]): Heading[] {
  const headings = components.flatMap(component =>
    component.type === 'rich-text'
      ? component.body.flatMap(node => (node.type === 'heading' && node.level === 2 ? [headingOf(node)] : []))
      : [],
  )
  return headings.length >= enough ? headings : []
}
