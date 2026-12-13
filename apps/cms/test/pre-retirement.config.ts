import { buildConfig, type CollectionConfig, type Field } from 'payload'
import { createCMSConfig } from '../src/payload.config'

/** Phase 1 of test/category-profile-retirement.integration.ts only: the
 * previous release, in which a category still accepted «Perfil sugerido para
 * páginas nuevas» (`defaultProfile`). The schema, columns and field contract are
 * identical to production; only the retirement marker of that field is absent,
 * so the real editorial command writes and attests the value exactly as the
 * previous release did. Never imported by production; refuses any database
 * that is not a disposable one. */
if (!/^\/illapa_disposable_[a-f0-9]{32}$/.test(new URL(process.env.DATABASE_URL || '').pathname)) {
  throw new Error('The pre-retirement fixture requires a disposable database')
}
const config = createCMSConfig()
const active = (field: Field): Field => 'name' in field && field.name === 'defaultProfile'
  ? { ...field, custom: Object.fromEntries(Object.entries(field.custom ?? {}).filter(([key]) => key !== 'illapaRetired')) } as Field
  : field
export default buildConfig({
  ...config,
  collections: (config.collections ?? []).map((collection: CollectionConfig) => collection.slug === 'categories'
    ? { ...collection, fields: collection.fields.map(active) }
    : collection),
})
