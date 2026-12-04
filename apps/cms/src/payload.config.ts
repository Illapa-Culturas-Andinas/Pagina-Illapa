import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildConfig, type Config } from 'payload'
import { es } from 'payload/i18n/es'
import sharp from 'sharp'
import { Media } from './collections/Media'
import { settingsFields } from './collections/SiteSettings'
import { Sites } from './collections/Sites'
import { Users } from './collections/Users'
import { EditorialPolicies, PolicyDelegations } from './collections/EditorialPolicies'
import { SiteMemberships } from './collections/SiteMemberships'
import { safeLoggerOptions } from './logging/safeLogger'
import { editorialCollection } from './editorial/collection'
import { editorialFields, contentTypes, taxonomyTypes } from './collections/content/fields'
import { workspace } from './editorial/workspace'
import { draftDiagnostics } from './editorial/draftDiagnostics'
import { mediaEndpoints } from './media/endpoints'
import { DeclarativeDefinitions, DeclarativeEntries } from './declarative/collections'
import { DeclarativeExposures } from './declarative/exposure'
import { attestIdentityWrites } from './operations/identityAttestation'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export function createCMSConfig(): Config { return {
  debug: false,
  i18n: { fallbackLanguage: 'es', supportedLanguages: { es } },
  logger: { options: safeLoggerOptions },
  admin: {
    user: Users.slug,
    theme: 'dark',
    importMap: { baseDir: dirname },
    components: {
      afterNavLinks: ['/admin/EditorialLink#EditorialLink'],
      views: { media: { Component: '/admin/EditorialView#MediaView', path: '/medios' }, editorial: { Component: '/admin/EditorialView#EditorialView', path: '/editorial' } },
    },
  },
  collections: [Users, Media, Sites, SiteMemberships, EditorialPolicies, PolicyDelegations, ...contentTypes.map(type => editorialCollection({ slug: type, fields: editorialFields(type), routable: true, workspace: { label: type } })),
    ...taxonomyTypes.map(type => editorialCollection({ slug: type, fields: editorialFields(type), publishedReferencesOnPublish: true, workspace: { label: type } })),
    editorialCollection({ slug: 'site-settings', fields: settingsFields(), uniqueSite: true, publishedReferencesOnly: true, workspace: { label: 'Ajustes del sitio' } }),
    DeclarativeDefinitions, DeclarativeEntries, DeclarativeExposures],
  endpoints: [...mediaEndpoints, { path: '/editorial/workspace', method: 'get', handler: workspace },
    { path: '/editorial/draft-diagnostics', method: 'get', handler: req => draftDiagnostics(req) }],
  // ADR-007 §2.2: /editorial/active-site (getActiveSite/setActiveSite) is registered
  // together with the header selector and the editorial workspace sync, so no
  // client can hold a site preference that the workspace does not follow.
  localization: {
    locales: [
      { code: 'en', label: 'English' },
      { code: 'es', label: 'Español' },
      { code: 'pt', label: 'Português' },
    ],
    defaultLocale: 'en',
    fallback: false,
  },
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  // TER-34: identity and authority writes carry the application attestation.
  db: attestIdentityWrites(postgresAdapter({
    push: false,
    pool: {
      connectionString: process.env.DATABASE_URL || '',
      connectionTimeoutMillis: 3000,
    },
  })),
  sharp,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  plugins: [],
} }

export default buildConfig(createCMSConfig())
