import { ValidationError, type CollectionConfig, type Where } from 'payload'
import { image, smallImage } from '../../catalog/shared/fields.ts'
import { inMySites, signedIn } from '../../shared/access.ts'
import { categoryPath, reservedSegments, slugFrom } from '../../shared/paths.ts'
import { tracked } from '../../shared/activity.ts'
import { activeSiteFilter, requireOwnSite, siteField } from '../../shared/siteScope.ts'
import { errors } from '../../shared/errors.ts'
import { l, say } from '../../shared/i18n.ts'
import { refuseIfUsed } from '../../shared/inUse.ts'
import { propagatePath } from './hooks.ts'

/** Categorías de un sitio. Forman la primera parte de la ruta de sus páginas:
 * «Tours › Culturales» + «cusco-7-dias» = /tours/culturales/cusco-7-dias/. */
export const Categories: CollectionConfig = {
  slug: 'categories',
  labels: { singular: l('Categoría', 'Category', 'Categoria'), plural: l('Categorías', 'Categories', 'Categorias') },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'path', 'site'],
    group: l('Contenido', 'Content', 'Conteúdo'),
    baseListFilter: activeSiteFilter,
  },
  access: { read: inMySites, create: signedIn, update: inMySites, delete: inMySites },
  hooks: {
    afterChange: [...tracked('categories').afterChange, propagatePath],
    afterDelete: tracked('categories').afterDelete,
    beforeDelete: [
      refuseIfUsed(
        [
          { collection: 'pages', field: 'category' },
          { collection: 'categories', field: 'parent' },
        ],
        errors.categoryInUse,
      ),
    ],
    beforeValidate: [
      requireOwnSite,
      async ({ data, originalDoc, req }) => {
        if (!data) return data
        const title = data.title ?? originalDoc?.title
        data.slug = slugFrom(data.slug || originalDoc?.slug, title)
        if (!data.slug) return data
        const parentId = data.parent === undefined ? originalDoc?.parent : data.parent
        const parent = parentId
          ? await req.payload.findByID({
              collection: 'categories',
              id: typeof parentId === 'object' ? parentId.id : parentId,
              req,
              overrideAccess: true,
              depth: 0,
              disableErrors: true,
            })
          : null
        if (parent && originalDoc && String(parent.id) === String(originalDoc.id))
          throw new ValidationError({ errors: [{ path: 'parent', message: say(req, errors.ownParent) }] })
        if (!parent && reservedSegments.includes(data.slug))
          throw new ValidationError({ errors: [{ path: 'slug', message: say(req, errors.reservedSlug) }] })
        data.path = categoryPath(data.slug, parent?.path ?? null)
        return data
      },
    ],
  },
  fields: [
    { name: 'title', label: l('Título', 'Title', 'Título'), type: 'text', required: true },
    {
      name: 'description',
      label: l('Descripción', 'Description', 'Descrição'),
      type: 'textarea',
      admin: {
        description: l(
          'Introducción que se muestra en el listado de la categoría.',
          'Intro shown on the category listing.',
          'Introdução exibida na listagem da categoria.',
        ),
      },
    },
    image('hero', 'image', l('Imagen de portada', 'Cover image', 'Imagem de capa')),
    smallImage('hero'),
    siteField,
    {
      name: 'slug',
      label: l('Final de la dirección (slug)', 'End of the address (slug)', 'Final do endereço (slug)'),
      type: 'text',
      index: true,
      admin: {
        position: 'sidebar',
        description: l(
          'Se genera a partir del título si lo deja vacío.',
          'Generated from the title when left empty.',
          'Gerado a partir do título se ficar vazio.',
        ),
      },
    },
    {
      name: 'parent',
      label: l('Categoría superior', 'Parent category', 'Categoria superior'),
      type: 'relationship',
      relationTo: 'categories',
      admin: { position: 'sidebar' },
      filterOptions: ({ data, id }): Where => ({
        and: [
          { site: { equals: typeof data?.site === 'object' ? data.site?.id : data?.site } },
          { id: { not_equals: id ?? 0 } },
        ],
      }),
    },
    {
      name: 'path',
      label: l('Ruta', 'Path', 'Caminho'),
      type: 'text',
      index: true,
      admin: { position: 'sidebar', readOnly: true },
    },
  ],
}
