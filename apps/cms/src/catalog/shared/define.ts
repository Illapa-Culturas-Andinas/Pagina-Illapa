import type { Field } from 'payload'
import type { ComponentBody, ComponentType } from '../../../../../packages/contracts/content.ts'
import type { Page } from '../../payload-types.ts'
import type { Label } from '../../shared/i18n.ts'
import type { Context } from './values.ts'

/** Datos de un componente tal como los guarda el panel. */
export type BlockOf<T extends ComponentType> = Extract<NonNullable<Page['components']>[number], { blockType: T }>

/**
 * Un componente del catálogo: cómo se llama, qué campos rellena el editor y cómo se entrega
 * a la web. `project` devuelve `null` cuando el componente está vacío: la web no lo recibe.
 */
export type Definition<T extends ComponentType> = {
  label: Label
  fields: Field[]
  project: (block: BlockOf<T>, context: Context) => ComponentBody<T> | null
}

export const define = <T extends ComponentType>(definition: Definition<T>): Definition<T> => definition
