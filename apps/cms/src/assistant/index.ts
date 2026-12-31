import type { Endpoint } from 'payload'
import { componentBlocks } from '../catalog/index.ts'
import { Pages } from '../collections/pages/index.ts'
import { idOf } from '../shared/access.ts'
import { json } from '../shared/http.ts'
import { describePages } from './schema.ts'

/**
 * Asistente de contenidos: un servicio aparte (illapa-agent) que corrige y crea páginas y
 * escribe el SEO de cada mercado, siempre como borrador. El panel habla con él a través de la API de la plataforma, que
 * deja constancia de cada uso; el CMS solo emite el permiso de minutos con el que el asistente
 * lee y guarda borradores en nombre de quien lo usa (`delegation.ts`) y le describe las páginas.
 */
const schema: Endpoint = {
  path: '/assistant/schema',
  method: 'get',
  handler: req => {
    if (!req.user) return json({ error: 'unauthorized' }, 401)
    return json(describePages(Pages.fields, componentBlocks))
  },
}

/**
 * GET /api/assistant/options — dónde puede crear una página quien pregunta: sus sitios, las
 * plantillas y las categorías de esos sitios. Se lee con sus permisos y solo sale lo necesario.
 */
const options: Endpoint = {
  path: '/assistant/options',
  method: 'get',
  handler: async req => {
    if (!req.user) return json({ error: 'unauthorized' }, 401)
    const mine = { req, user: req.user, overrideAccess: false, depth: 0, pagination: false } as const
    const [sites, templates, categories] = await Promise.all([
      req.payload.find({ ...mine, collection: 'sites', select: { name: true, locale: true } }),
      req.payload.find({ ...mine, collection: 'templates', select: { name: true } }),
      req.payload.find({ ...mine, collection: 'categories', select: { title: true, path: true, site: true } }),
    ])
    return json({
      sites: sites.docs.map(({ id, name, locale }) => ({ id, name, locale })),
      templates: templates.docs.map(({ id, name }) => ({ id, name })),
      categories: categories.docs.map(({ id, title, path, site }) => ({ id, title, path, site: idOf(site) })),
    })
  },
}

export const assistantEndpoints: Endpoint[] = [schema, options]
