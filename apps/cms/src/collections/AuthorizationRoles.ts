import { sql } from '@payloadcms/db-postgres'
import { APIError, ValidationError, type CollectionConfig } from 'payload'
import { scopeLabels, validCapabilities } from '../access/capabilities'
import { globalAccess, hasGlobalCapability, writeAuthority } from '../access/permissions'
import { assertSameOrigin } from '../editorial/workspace'
import { attestAuthorityActor } from '../operations/identityAttestation'

const manage = globalAccess('roles.manage')

export const AuthorizationRoles: CollectionConfig = {
  slug: 'authorization-roles',
  labels: { singular: 'Rol configurable', plural: 'Roles y permisos' },
  graphQL: false,
  lockDocuments: false,
  disableDuplicate: true,
  admin: { useAsTitle: 'name', defaultColumns: ['name', 'scope', 'description'],
    description: 'Un rol reúne las capacidades que se conceden desde Accesos por sitio o Permisos globales. Si cambia el rol, el cambio se aplica a todas sus asignaciones.' },
  access: {
    read: async ({ req }) => await hasGlobalCapability(req, 'roles.manage') ||
      await hasGlobalCapability(req, 'memberships.manage') || await hasGlobalCapability(req, 'audit.read'),
    create: manage, update: manage, delete: () => false,
  },
  hooks: {
    beforeChange: [async ({ req, data, originalDoc, operation }) => {
      assertSameOrigin(req)
      const scope = data.scope ?? originalDoc?.scope
      const caps = data.capabilities ?? originalDoc?.capabilities ?? []
      if (operation === 'update' && originalDoc && scope !== originalDoc.scope) throw new ValidationError({ errors: [{ path: 'scope', message: 'El ámbito del rol es permanente.' }] })
      if (!validCapabilities(caps, scope)) throw new ValidationError({ errors: [{ path: 'capabilities', message: 'Seleccione capacidades únicas del ámbito del rol.' }] })
      const { actor, db } = await writeAuthority(req, 'roles.manage')
      const previous = JSON.stringify(originalDoc?.capabilities ?? [])
      const next = JSON.stringify(caps)
      const { rows } = await db.execute<{ allowed: boolean }>(sql`
        SELECT illapa_can_configure_role(${actor.id}, ${originalDoc?.id ?? null}, ${scope}, ${next}::jsonb)
          AND illapa_can_configure_role(${actor.id}, ${originalDoc?.id ?? null}, ${scope}, ${previous}::jsonb) AS allowed`)
      if (!rows[0]?.allowed) throw new APIError('No puede modificar un rol propio ni administrar capacidades que no posee.', 403)
      await attestAuthorityActor(db, actor.id)
      const { preset: _preset, ...editable } = data
      void _preset
      return { ...editable, capabilities: caps }
    }],
    beforeDelete: [() => { throw new APIError('Los roles se conservan para la auditoría.', 403) }],
  },
  fields: [
    { name: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 120 },
    { name: 'description', label: 'Descripción', type: 'textarea' },
    { name: 'scope', label: 'Ámbito', type: 'select', required: true,
      options: [{ label: scopeLabels.site, value: 'site' }, { label: scopeLabels.global, value: 'global' }],
      admin: { description: 'El ámbito se fija al crear el rol. Define dónde se pueden conceder sus capacidades.' } },
    { name: 'capabilities', label: 'Capacidades', type: 'json', required: true, defaultValue: [],
      admin: { components: { Field: '/admin/users/CapabilityCheckboxes#CapabilityCheckboxes' } },
      validate: (value, { siblingData }) => validCapabilities(value, (siblingData as { scope?: unknown }).scope) || 'Seleccione capacidades del ámbito del rol.' },
  ],
}
