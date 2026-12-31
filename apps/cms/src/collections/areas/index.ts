import type { CollectionAfterChangeHook, CollectionConfig } from 'payload'
import { type Account, adminOnly, idOf, isAdmin } from '../../shared/access.ts'
import { tracked } from '../../shared/activity.ts'
import { revokeKeysOnAreaChange } from '../../shared/apiKeys.ts'
import { errors } from '../../shared/errors.ts'
import { l } from '../../shared/i18n.ts'
import { refuseIfUsed } from '../../shared/inUse.ts'

const activity = tracked('areas')

/** Al cambiar los sitios de un área, sus personas dejan los que ya no tiene (collections/users/area.ts). */
const refitPeople: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
  if (operation !== 'update') return doc
  const { skipActivity } = req.context
  req.context.skipActivity = true // consecuencia del cambio: no es una acción sobre cada cuenta
  try {
    const { errors: failed } = await req.payload.update({
      collection: 'users',
      where: { area: { equals: doc.id } },
      data: { area: doc.id },
      req,
      overrideAccess: true,
      depth: 0,
    })
    // Si una cuenta no se pudo ajustar, tampoco se guarda el área: conservaría sitios que ya no le tocan.
    if (failed.length) throw new Error(`Área ${doc.id}: ${failed.map(({ message }) => message).join('; ')}`)
  } finally {
    req.context.skipActivity = skipActivity
  }
  return doc
}

/**
 * Áreas de la empresa (marketing, ventas, desarrollo…): los grupos en que se reparten las cuentas. Un
 * área dice en qué sitios trabaja su gente, y su jefe da de alta y gestiona a sus editores. Las crea y
 * las cambia el administrador.
 */
export const Areas: CollectionConfig = {
  slug: 'areas',
  labels: { singular: l('Área', 'Area', 'Área'), plural: l('Áreas', 'Areas', 'Áreas') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'sites'],
    hidden: ({ user }) => !isAdmin(user as unknown as Account | null),
    group: l('Administración', 'Administration', 'Administração'),
    description: l(
      'Los grupos de la empresa que usan el panel. Abra un área para ver a sus personas y añadir otras; el jefe de cada área puede añadir a sus propios editores.',
      'The company groups that use the panel. Open an area to see its people and add more; each area manager can add their own editors.',
      'Os grupos da empresa que usam o painel. Abra uma área para ver suas pessoas e adicionar outras; o chefe de cada área pode adicionar seus próprios editores.',
    ),
  },
  access: {
    read: ({ req }) => {
      const user = req.user as Account | null
      if (!user) return false
      return isAdmin(user) || { id: { equals: idOf(user.area) ?? 0 } }
    },
    create: adminOnly,
    update: adminOnly,
    delete: adminOnly,
  },
  hooks: {
    afterChange: [...activity.afterChange, refitPeople, revokeKeysOnAreaChange],
    afterDelete: activity.afterDelete,
    beforeDelete: [refuseIfUsed([{ collection: 'users', field: 'area' }], errors.areaInUse)],
  },
  fields: [
    { name: 'name', label: l('Nombre', 'Name', 'Nome'), type: 'text', required: true, unique: true },
    {
      name: 'sites',
      label: l('Sitios', 'Sites', 'Sites'),
      type: 'relationship',
      relationTo: 'sites',
      hasMany: true,
      required: true,
      // Lo habitual es que un área trabaje en todos los mercados.
      defaultValue: async ({ req }) => {
        const { docs } = await req.payload.find({
          collection: 'sites',
          req,
          overrideAccess: true,
          depth: 0,
          pagination: false,
          select: { siteId: true },
        })
        return docs.map(({ id }) => id)
      },
      admin: {
        allowCreate: false,
        allowEdit: false,
        description: l(
          'Dónde trabaja esta área. Su jefe solo puede dar acceso a estos sitios; si quita uno, sus personas dejan de verlo.',
          'Where this area works. Its manager can only give access to these sites; if you remove one, its people stop seeing it.',
          'Onde esta área trabalha. Seu chefe só pode dar acesso a estes sites; se remover um, suas pessoas deixam de vê-lo.',
        ),
      },
    },
    {
      name: 'usesApi',
      label: l('Sus personas son programadores', 'Its people are developers', 'Suas pessoas são programadores'),
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: l(
          'Márquelo solo en las áreas que conectan otros programas con la plataforma por medio de la API: podrán crear sus propias claves. Si lo desmarca, se anulan.',
          'Tick it only for areas that connect other programs to the platform through the API: they can create their own keys. Unticking it revokes them.',
          'Marque apenas nas áreas que conectam outros programas à plataforma por meio da API: poderão criar suas próprias chaves. Ao desmarcar, elas são revogadas.',
        ),
      },
    },
    {
      name: 'people',
      label: l('Personas', 'People', 'Pessoas'),
      type: 'join',
      collection: 'users',
      on: 'area',
      admin: { defaultColumns: ['name', 'email', 'role', 'emailVerifiedAt'] },
    },
  ],
}
