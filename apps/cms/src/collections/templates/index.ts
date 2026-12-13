import { APIError, type CollectionConfig } from 'payload'
import { templateLimits, templateModes, templateSlotTypes } from '../../editorial/composition/model.ts'
import { isTemplateWrite, templateCommand } from '../../editorial/composition/templates.ts'
import { templateCatalog, templateSources, templateWorkspace } from '../../editorial/composition/endpoints.ts'
import { assertSameOrigin } from '../../editorial/workspace.ts'
import { requireEditorialIdentity } from '../../editorial/authority.ts'
import { hasGlobalCapability } from '../../access/permissions.ts'
import { templateCapabilities } from '../../editorial/templateAuthority.ts'

/** TER-46 · Global linked templates (slug `templates`, no siteId).
 *
 * The Payload document is the working draft of the structure. Every save goes
 * through POST /api/templates/command, which also writes an attested immutable
 * revision; publications live in `template_publications` (immutable), and only
 * they reach pages and the public read. Native REST/Local API writes and deletes
 * are refused; native reads are limited to global administrators. */
export const Templates: CollectionConfig = {
  slug: 'templates',
  labels: { singular: 'Plantilla', plural: 'Plantillas' },
  admin: { useAsTitle: 'title', description: 'Gestione las plantillas globales desde el módulo Plantillas (/admin/plantillas).', defaultColumns: ['title', 'mode', 'updatedAt'] },
  access: {
    read: async ({ req }) => (await Promise.all(templateCapabilities.map(capability => hasGlobalCapability(req, capability)))).some(Boolean),
    readVersions: () => false,
    create: ({ req }) => isTemplateWrite(req),
    update: ({ req }) => isTemplateWrite(req),
    delete: () => false,
  },
  hooks: {
    beforeOperation: [({ args, operation, req }) => {
      if (['create', 'update', 'delete', 'restoreVersion'].includes(operation) && !isTemplateWrite(req)) {
        throw new APIError('Use el flujo autorizado de plantillas', 403)
      }
      return args
    }],
  },
  endpoints: [
    { path: '/command', method: 'post', handler: async req => {
      requireEditorialIdentity(req)
      assertSameOrigin(req)
      return Response.json(await templateCommand(req, await req.json?.()))
    } },
    { path: '/workspace', method: 'get', handler: templateWorkspace },
    { path: '/sources', method: 'get', handler: templateSources },
    { path: '/catalog', method: 'get', handler: templateCatalog },
  ],
  fields: [
    { name: 'title', label: 'Título', type: 'text', required: true, maxLength: templateLimits.title },
    { name: 'description', label: 'Descripción', type: 'textarea', maxLength: templateLimits.description },
    { name: 'mode', label: 'Modalidad', type: 'select', required: true, defaultValue: 'flexible',
      options: templateModes.map(value => ({ value, label: value === 'fixed' ? 'Fija (las páginas no añaden componentes)' : 'Flexible (admite componentes locales)' })) },
    { name: 'slots', label: 'Componentes', type: 'array', maxRows: templateLimits.slots, fields: [
      { name: 'slotId', label: 'Identificador estable', type: 'text', required: true, maxLength: 36 },
      { name: 'type', label: 'Tipo de componente', type: 'select', required: true, options: [...templateSlotTypes] },
      { name: 'schemaVersion', label: 'Versión de esquema', type: 'number', required: true, min: 1 },
      { name: 'label', label: 'Nombre', type: 'text', required: true, maxLength: templateLimits.label },
      { name: 'sourcePage', label: 'Página de origen', type: 'text', maxLength: 20 },
      { name: 'sourceInstance', label: 'Instancia de origen', type: 'text', maxLength: 36 },
    ] },
  ],
}
