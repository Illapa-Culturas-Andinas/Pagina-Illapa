
import { componentTypes } from './components-v1.ts'
import { publicPathnameInputPattern } from './public-pathname-v1.ts'
import {
  categoryCountLimit, categoryDepthLimit, listingCursorPattern, listingDefaultLimit, listingMaxLimit,
  publicCategoriesV2Path, publicComponentsV2Path, publicListingV2Path, publicRouteV2Path,
} from './public-navigation-v2.ts'

export function navigationOpenAPI({ array, object, ref, reply, siteId, page }) {
  const { composition, ...base } = page.properties
  const categoryPath = { type: 'string', maxLength: 240, pattern: `^/(?:[a-z0-9]+(?:-[a-z0-9]+)*/){1,${categoryDepthLimit}}$` }
  const inputPath = { type: 'string', minLength: 1, maxLength: 240, pattern: publicPathnameInputPattern }
  const cursor = { type: 'string', pattern: listingCursorPattern }
  const query = (name, schema, required = true) => ({ in: 'query', name, required, schema })
  const operation = (operationId, summary, schema, parameters = [], governed = true) => ({ get: {
    operationId, summary, parameters,
    description: 'Cada parámetro se admite una sola vez. Se rechazan parámetros desconocidos.',
    responses: {
      200: reply(summary, ref(schema)),
      400: reply('Solicitud inválida', ref('Error400')),
      ...(governed ? {
        404: reply('Sitio, ruta o categoría pública no disponible', ref('Error404')),
        503: reply('Lectura pública no disponible', ref('Error503')),
      } : {}),
    },
  } })
  const listingItem = object(['pathname', 'title', 'summary', 'seo', 'image'], {
    pathname: base.pathname, title: base.title, summary: base.summary, seo: base.seo,
    image: { oneOf: [
      object(['title', 'alt', 'urls'], {
        title: { type: 'string', maxLength: 20000 }, alt: { type: 'string', maxLength: 20000 },
        urls: object(['original', 'card', 'hero'], Object.fromEntries(['original', 'card', 'hero'].map(variant =>
          [variant, { type: 'string', maxLength: 2000, pattern: '^/public/v1/image\\?' }]))),
      }),
      { type: 'null', description: 'La composición pública carece de imágenes.' },
    ] },
  })
  return {
    paths: {
      [publicRouteV2Path]: operation('getRoute', 'Resolver una ruta publicada', 'PublicRouteV2', [siteId, query('path', inputPath)]),
      [publicCategoriesV2Path]: operation('getCategories', 'Leer el árbol de categorías publicadas', 'PublicCategoriesV2', [siteId]),
      [publicListingV2Path]: operation('getListing', 'Listar páginas publicadas de una categoría', 'PublicListingV2', [
        siteId, query('category', { ...inputPath, description: 'Ruta canónica de la categoría. La portada no es una categoría.' }),
        query('limit', { type: 'integer', minimum: 1, maximum: listingMaxLimit, default: listingDefaultLimit }, false),
        query('cursor', { ...cursor, description: 'Cursor opaco emitido por la respuesta anterior para el mismo sitio y categoría.' }, false),
      ]),
      [publicComponentsV2Path]: operation('getComponents', 'Leer el catálogo global de componentes', 'PublicComponentsV2', [], false),
    },
    schemas: {
      PublicRouteV2: { oneOf: [ref('PublicPageV2'), ref('PublicCategoryRouteV2')], discriminator: {
        propertyName: 'kind', mapping: { page: '#/components/schemas/PublicPageV2', category: '#/components/schemas/PublicCategoryRouteV2' },
      } },
      PublicCategoryRouteV2: object([...page.required, 'listing'], {
        ...base, kind: { const: 'category' }, pathname: categoryPath, listing: object(['category'], { category: categoryPath }),
      }),
      PublicCategoriesV2: object(['schemaVersion', 'siteId', 'categories'], {
        schemaVersion: { const: 2 }, siteId: siteId.schema, categories: array(ref('PublicCategoryV2'), categoryCountLimit),
      }, { description: `Hasta ${categoryDepthLimit} niveles y ${categoryCountLimit} categorías en total. Si se excede el límite se devuelve 503.` }),
      PublicCategoryV2: object(['pathname', 'title', 'children'], {
        pathname: categoryPath, title: base.title, children: array(ref('PublicCategoryV2'), categoryCountLimit),
      }),
      PublicListingItemV2: listingItem,
      PublicListingV2: object(['schemaVersion', 'siteId', 'category', 'items', 'hasMore', 'nextCursor'], {
        schemaVersion: { const: 2 }, siteId: siteId.schema, category: categoryPath, items: array(ref('PublicListingItemV2'), listingMaxLimit),
        hasMore: { type: 'boolean' }, nextCursor: { oneOf: [cursor, { type: 'null', description: 'Última página.' }] },
      }, { description: 'Orden ascendente por ruta canónica. Cada página se lee en un snapshot propio.' }),
      PublicComponentsV2: object(['schemaVersion', 'components'], {
        schemaVersion: { const: 2 }, components: array(object(['type', 'versions'], {
          type: { enum: [...componentTypes] }, versions: { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'integer', minimum: 1 } },
        }), componentTypes.length, { minItems: componentTypes.length }),
      }),
    },
  }
}
