import { ValidationError, type CollectionConfig, type Where } from 'payload'
import { image, smallImage } from '../../catalog/shared/fields.ts'
import { inMySites, signedIn } from '../../shared/access.ts'
import { categoryPath, reservedSegments, slugFrom } from '../../shared/paths.ts'
import { tracked } from '../../shared/activity.ts'
import { activeSiteFilter, requireOwnSite, siteField } from '../../shared/siteScope.ts'
import { errors } from '../../shared/errors.ts'
import { l, say } from '../../shared/i18n.ts'
import { refuseIfUsed } from '../../shared/inUse.ts'
import { categoryFromQuery } from './defaults.ts'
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
    components: { views: { list: { Component: '/admin/categories/CategoryList#CategoryList' } } },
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
          throw new ValidationError({ req, errors: [{ path: 'parent', message: say(req, errors.ownParent) }] })
        if (!parent && reservedSegments.includes(data.slug))
          throw new ValidationError({ req, errors: [{ path: 'slug', message: say(req, errors.reservedSlug) }] })
        data.path = categoryPath(data.slug, parent?.path ?? null)
        return data
      },
    ],
  },
  fields: [
    { name: 'title', label: l('Nombre', 'Name', 'Nome'), type: 'text', required: true },
    {
      name: 'heading',
      label: l('Título de su página', 'Title of its page', 'Título da sua página'),
      type: 'text',
      maxLength: 160,
      admin: {
        description: l(
          'Lo que se lee arriba del listado y en Google: el nombre puede ser «Cusco» y el título, «Tours en Cusco y Machu Picchu». Vacío, se usa el nombre.',
          'What is read above the listing and on Google: the name can be "Cusco" and the title "Tours in Cusco and Machu Picchu". When empty, the name is used.',
          'O que se lê acima da listagem e no Google: o nome pode ser «Cusco» e o título, «Passeios em Cusco e Machu Picchu». Vazio, usa-se o nome.',
        ),
      },
    },
    {
      name: 'description',
      label: l('Descripción', 'Description', 'Descrição'),
      type: 'textarea',
      admin: {
        description: l(
          'Introducción del listado de la categoría. También es su descripción en Google: hasta unos 155 caracteres se lee entera.',
          'Intro of the category listing. It is also its description on Google: up to about 155 characters shows in full.',
          'Introdução da listagem da categoria. Também é sua descrição no Google: até cerca de 155 caracteres aparece inteira.',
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
          'Se genera a partir del nombre si lo deja vacío.',
          'Generated from the name when left empty.',
          'Gerado a partir do nome se ficar vazio.',
        ),
      },
    },
    {
      name: 'parent',
      label: l('Está dentro de', 'It is inside', 'Está dentro de'),
      type: 'relationship',
      relationTo: 'categories',
      // «Añadir una subcategoría» abre `…/create?parent=12`.
      defaultValue: ({ req }) => categoryFromQuery(req, 'parent'),
      admin: {
        position: 'sidebar',
        components: { Field: '/admin/categories/CategoryField#CategoryField' },
        description: l(
          'Si elige una, esta pasa a ser su subcategoría.',
          'If you choose one, this becomes its subcategory.',
          'Se escolher uma, esta passa a ser sua subcategoria.',
        ),
      },
      filterOptions: ({ data, id }): Where => ({
        and: [
          { site: { equals: typeof data?.site === 'object' ? data.site?.id : data?.site } },
          { id: { not_equals: id ?? 0 } },
        ],
      }),
    },
    {
      name: 'path',
      label: l('Dirección completa', 'Full address', 'Endereço completo'),
      type: 'text',
      index: true,
      admin: { position: 'sidebar', readOnly: true },
    },
  ],
}
