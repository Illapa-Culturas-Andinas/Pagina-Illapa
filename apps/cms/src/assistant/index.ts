import type { Endpoint } from 'payload'
import { componentBlocks } from '../catalog/index.ts'
import { Pages } from '../collections/pages/index.ts'
import { json } from '../shared/http.ts'
import { describePages } from './schema.ts'

/**
 * Asistente de contenidos: un servicio aparte (illapa-agent) que corrige, mejora y completa
 * los textos de las páginas. El panel habla con él a través de la API de la plataforma, que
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

export const assistantEndpoints: Endpoint[] = [schema]
