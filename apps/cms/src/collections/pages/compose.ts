import type { PayloadRequest } from 'payload'
import { componentDefaults } from '../../catalog/index.ts'
import { arrange, slotsOf, type Block, type Slot } from './composition.ts'

/** Ranuras de una plantilla, leídas una vez por petición. */
export async function templateSlots(req: PayloadRequest, template: unknown): Promise<Slot[] | null> {
  if (!template) return null
  if (typeof template === 'object') return slotsOf(template)
  const cache = (req.context.templateSlots ??= new Map()) as Map<unknown, Promise<Slot[] | null>>
  if (!cache.has(template)) {
    cache.set(
      template,
      req.payload
        .findByID({
          collection: 'templates',
          id: template as number,
          req,
          overrideAccess: true,
          depth: 0,
          disableErrors: true,
        })
        .then(slotsOf),
    )
  }
  return cache.get(template)!
}

/** Componentes de una página en el orden vigente de su plantilla. */
export async function composed(req: PayloadRequest, template: unknown, components: unknown): Promise<Block[]> {
  const blocks = arrange(Array.isArray(components) ? (components as Block[]) : [], await templateSlots(req, template))
  // Un bloque que acaba de añadir la plantilla (aún sin identificador) nace con sus valores por defecto.
  return blocks.map(block => (block.id ? block : { ...componentDefaults(block.blockType), ...block }))
}
