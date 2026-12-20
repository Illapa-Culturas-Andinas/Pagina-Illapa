import type { Block, Field } from 'payload'
import { componentTypes, type Component, type ComponentType } from '@platform/contracts/content'
import { l, type Label } from '../shared/i18n.ts'
import { campaigns } from './campaigns.ts'
import { contact } from './contact.ts'
import { cta } from './cta.ts'
import { dataList } from './data-list.ts'
import { faq } from './faq.ts'
import { features } from './features.ts'
import { gallery } from './gallery.ts'
import { hero } from './hero.ts'
import { imageComponent } from './image.ts'
import { includes } from './includes.ts'
import { itinerary } from './itinerary.ts'
import { listComponent } from './list.ts'
import { logos } from './logos.ts'
import { map } from './map.ts'
import { pageCards } from './page-cards.ts'
import { pricing } from './pricing.ts'
import { reviews } from './reviews.ts'
import { richTextComponent } from './rich-text.ts'
import type { Definition } from './shared/define.ts'
import type { Context } from './shared/values.ts'
import { stats } from './stats.ts'
import { table } from './table.ts'
import { team } from './team.ts'
import { testimonials } from './testimonials.ts'
import { tourFacts } from './tour-facts.ts'
import { video } from './video.ts'

/**
 * Catálogo global de componentes (Code First). Cada tipo vive en su archivo, con sus campos
 * y su proyección; aquí solo se reúnen. Es el mismo catálogo para todos los sitios: cada
 * página guarda sus propios datos (un FAQ puede tener 5 preguntas en un tour y 7 en otro).
 *
 * Añadir un componente: su tipo en el contrato, su archivo aquí y su carpeta en la web.
 */
const catalog: { [T in ComponentType]: Definition<T> } = {
  hero,
  'rich-text': richTextComponent,
  stats,
  logos,
  features,
  'page-cards': pageCards,
  cta,
  'tour-facts': tourFacts,
  list: listComponent,
  itinerary,
  includes,
  gallery,
  faq,
  image: imageComponent,
  contact,
  testimonials,
  pricing,
  map,
  video,
  table,
  'data-list': dataList,
  team,
  campaigns,
  reviews,
}

/** Campos comunes a toda instancia: la ranura de plantilla que ocupa y su visibilidad en esta página. */
const instanceFields: Field[] = [
  { name: 'slotId', type: 'text', admin: { hidden: true } },
  {
    name: 'hidden',
    label: l('Ocultar en esta página', 'Hide on this page', 'Ocultar nesta página'),
    type: 'checkbox',
    defaultValue: false,
  },
]

export const componentLabels = Object.fromEntries(componentTypes.map(type => [type, catalog[type].label])) as Record<
  ComponentType,
  Label
>

export const componentBlocks: Block[] = componentTypes.map(type => ({
  slug: type,
  labels: { singular: catalog[type].label, plural: catalog[type].label },
  admin: { disableBlockName: true, components: { Label: '/admin/pages/BlockLabel#BlockLabel' } },
  fields: [...catalog[type].fields, ...instanceFields],
}))

const isKnown = (type: string): type is ComponentType => (componentTypes as readonly string[]).includes(type)

/** Valores por defecto declarados en los campos de un componente (también dentro de sus filas). */
function defaultsOf(fields: Field[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const field of fields) {
    if (field.type === 'row') Object.assign(out, defaultsOf(field.fields))
    else if ('name' in field && 'defaultValue' in field && typeof field.defaultValue !== 'function') {
      if (field.defaultValue !== undefined) out[field.name] = field.defaultValue
    }
  }
  return out
}

const defaults = Object.fromEntries(
  componentTypes.map(type => [type, defaultsOf([...catalog[type].fields, ...instanceFields])]),
) as Record<ComponentType, Record<string, unknown>>

/**
 * Valores iniciales de un componente recién añadido por la plantilla. El panel los pone solo al
 * crear un bloque; cuando el bloque lo crea el servidor, hay que dárselos aquí.
 */
export const componentDefaults = (type: string): Record<string, unknown> => (isKnown(type) ? { ...defaults[type] } : {})

type StoredBlock = { blockType: string; hidden?: boolean | null; id?: string | null; slotId?: string | null }

/** Componentes visibles y con contenido, en el orden recibido (el de la plantilla). */
export function projectComponents(blocks: readonly StoredBlock[] | null | undefined, context: Context): Component[] {
  return (blocks ?? []).flatMap((block, index): Component[] => {
    if (block.hidden || !isKnown(block.blockType)) return []
    const type = block.blockType
    // El tipo del bloque elige su proyección: el compilador no puede relacionarlos uno a uno.
    const project = catalog[type].project as (block: StoredBlock, context: Context) => object | null
    const body = project(block, context)
    return body ? [{ type, id: String(block.id ?? block.slotId ?? index), ...body } as Component] : []
  })
}
