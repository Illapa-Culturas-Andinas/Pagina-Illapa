import type { CollectionConfig } from 'payload'
import { componentTypes } from '@platform/contracts/content'
import { adminOnly, isAdmin, signedIn } from '../../shared/access.ts'
import { componentLabels } from '../../catalog/index.ts'
import { slugify } from '../../shared/paths.ts'
import { tracked } from '../../shared/activity.ts'
import { previewUrl } from '../pages/preview.ts'
import { errors } from '../../shared/errors.ts'
import { l } from '../../shared/i18n.ts'
import { refuseIfUsed } from '../../shared/inUse.ts'

/**
 * Plantillas globales: las comparten todos los sitios y mercados para que la empresa
 * mantenga un mismo diseño. Una plantilla solo dice qué componentes lleva una página y
 * en qué orden. Arrastre las filas para reordenar: al guardar, el cambio vale para
 * todas las páginas que usan la plantilla, sin tocar el contenido de ninguna.
 */
export const Templates: CollectionConfig = {
  slug: 'templates',
  labels: { singular: l('Plantilla', 'Template', 'Modelo'), plural: l('Plantillas', 'Templates', 'Modelos') },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'description', 'updatedAt'],
    group: l('Contenido', 'Content', 'Conteúdo'),
    description: l(
      'Una plantilla define los componentes de una página y su orden, para todos los sitios. Arrastre para reordenar; el cambio se aplica al guardar a todas las páginas que la usan.',
      'A template defines the components of a page and their order, for every site. Drag to reorder; saving applies the change to every page that uses it.',
      'Um modelo define os componentes de uma página e sua ordem, para todos os sites. Arraste para reordenar; ao salvar, a mudança vale para todas as páginas que o usam.',
    ),
  },
  access: {
    read: signedIn,
    create: adminOnly,
    delete: adminOnly,
    // Los editores las reordenan solo si la política de la plataforma lo permite.
    update: async ({ req }) =>
      isAdmin(req.user) ||
      (Boolean(req.user) &&
        (await req.payload.findGlobal({ slug: 'settings', req, overrideAccess: true, depth: 0 }))
          .editorsCanEditTemplates !== false),
  },
  // Enlace de vista previa de una página de ejemplo, para probar un orden antes de guardarlo.
  endpoints: [
    {
      path: '/preview-link',
      method: 'get',
      handler: async req => {
        const id = Number(new URL(req.url ?? '', 'http://cms').searchParams.get('page'))
        if (!req.user || !Number.isSafeInteger(id)) return Response.json({ url: null }, { status: 400 })
        const page = await req.payload.findByID({
          collection: 'pages',
          id,
          req,
          overrideAccess: false,
          user: req.user,
          draft: true,
          depth: 0,
          disableErrors: true,
        })
        return Response.json({ url: page ? await previewUrl(page, req) : null })
      },
    },
  ],
  hooks: {
    ...tracked('templates'),
    beforeDelete: [refuseIfUsed([{ collection: 'pages', field: 'template' }], errors.templateInUse)],
    beforeValidate: [
      ({ data, originalDoc }) => {
        if (data) data.key = slugify(data.key || originalDoc?.key || data.name || '')
        return data
      },
    ],
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'name', label: l('Nombre', 'Name', 'Nome'), type: 'text', required: true },
        {
          name: 'key',
          label: l('Clave', 'Key', 'Chave'),
          type: 'text',
          unique: true,
          index: true,
          admin: {
            description: l(
              'Identifica la plantilla ante la web (home, tour, blog…).',
              'Identifies the template to the website (home, tour, blog…).',
              'Identifica o modelo para o site (home, tour, blog…).',
            ),
          },
        },
      ],
    },
    { name: 'description', label: l('Descripción', 'Description', 'Descrição'), type: 'textarea' },
    {
      name: 'preview',
      type: 'ui',
      admin: { components: { Field: '/admin/templates/TemplatePreview#TemplatePreview' } },
    },
    {
      name: 'slots',
      label: l('Componentes', 'Components', 'Componentes'),
      type: 'array',
      maxRows: 40,
      labels: {
        singular: l('Componente', 'Component', 'Componente'),
        plural: l('Componentes', 'Components', 'Componentes'),
      },
      admin: {
        components: { RowLabel: '/admin/templates/SlotLabel#SlotLabel' },
        description: l(
          'Arrastre para cambiar el orden. Quitar un componente lo retira de todas las páginas de esta plantilla. Sin ninguno, cada página compone los suyos.',
          'Drag to change the order. Removing a component removes it from every page of this template. With none, each page arranges its own.',
          'Arraste para mudar a ordem. Remover um componente o retira de todas as páginas deste modelo. Sem nenhum, cada página compõe os seus.',
        ),
      },
      fields: [
        {
          name: 'component',
          label: l('Componente', 'Component', 'Componente'),
          type: 'select',
          required: true,
          options: componentTypes.map(value => ({ value, label: componentLabels[value] })),
        },
      ],
    },
  ],
}
