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
import { AuthorizationRoles } from './collections/AuthorizationRoles'
import { GlobalGrants } from './collections/GlobalGrants'
import { safeLoggerOptions } from './logging/safeLogger'
import { editorialCollection } from './editorial/collection'
import { editorialFields, contentTypes, taxonomyTypes } from './collections/content/fields'
import { workspace } from './editorial/workspace'
import { draftDiagnostics } from './editorial/draftDiagnostics'
import { activeSiteKey, accessibleSites, getActiveSite, setActiveSite } from './editorial/activeSite'
import { mediaEndpoints } from './media/endpoints'
import { DeclarativeDefinitions, DeclarativeEntries } from './declarative/collections'
import { DeclarativeExposures } from './declarative/exposure'
import { attestIdentityWrites } from './operations/identityAttestation'
import { Templates } from './collections/templates'
import { assertRuntimeDatabaseRole } from './operations/runtimeDatabaseRole'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export function createCMSConfig(): Config { return {
  debug: false,
  onInit: assertRuntimeDatabaseRole,
  i18n: { fallbackLanguage: 'es', supportedLanguages: { es }, translations: { es: { general: { locale: 'Idioma del contenido' } } } },
  logger: { options: safeLoggerOptions },
  admin: {
    user: Users.slug,
    theme: 'dark',
    avatar: 'default',
    importMap: { baseDir: dirname },
    components: {
      // ADR-007 §2.1–2.2: module navigation, Configuración and the active site selector.
      Nav: '/admin/IllapaNav#IllapaNav',
      beforeNavLinks: ['/admin/ModuleLinks#ModuleLinks'],
      actions: ['/admin/SiteSelector#SiteSelector'],
      providers: ['/admin/ActiveSiteProvider#ActiveSiteProvider'],
      views: { media: { Component: '/admin/EditorialView#MediaView', path: '/medios' }, editorial: { Component: '/admin/EditorialView#EditorialView', path: '/editorial' },
        personas: { Component: '/admin/users/UsersView#UsersView', path: '/personas' },
        configuracion: { Component: '/admin/SettingsView#SettingsView', path: '/configuracion' },
        // TER-46/47: global templates module (authority is decided in the endpoints).
        plantillas: { Component: '/admin/templates/TemplatesView#TemplatesView', path: '/plantillas' },
        dashboard: { Component: '/admin/HomeView#HomeView' } },
    },
  },
  collections: [Users, Media, Sites, SiteMemberships, AuthorizationRoles, GlobalGrants, EditorialPolicies, PolicyDelegations, ...contentTypes.map(type => editorialCollection({ slug: type, fields: editorialFields(type), routable: true, workspace: { label: type } })),
    ...taxonomyTypes.map(type => editorialCollection({ slug: type, fields: editorialFields(type), publishedReferencesOnPublish: true, workspace: { label: type } })),
    editorialCollection({ slug: 'site-settings', fields: settingsFields(), uniqueSite: true, publishedReferencesOnly: true, workspace: { label: 'Ajustes del sitio' } }),
    DeclarativeDefinitions, DeclarativeEntries, DeclarativeExposures, Templates],
  endpoints: [...mediaEndpoints, { path: '/editorial/workspace', method: 'get', handler: workspace },
    { path: '/editorial/draft-diagnostics', method: 'get', handler: req => draftDiagnostics(req) },
    // ADR-007 §2.2: registered together with the header selector and the workspace sync.
    { path: '/editorial/active-site', method: 'get', handler: getActiveSite },
    { path: '/editorial/active-site', method: 'post', handler: setActiveSite }],
  localization: {
    locales: [
      { code: 'en', label: 'English' },
      { code: 'es', label: 'Español' },
      { code: 'pt', label: 'Português' },
    ],
    defaultLocale: 'en',
    // ADR-007 §2.2: the content language follows the active site; it is not a
    // second, independent selector. UI only: access is decided elsewhere.
    filterAvailableLocales: async ({ locales, req }) => {
      const key = activeSiteKey(req.headers?.get('cookie'))
      if (!key || !req.user) return locales
      const site = (await accessibleSites(req)).find(item => item.siteId === key)
      const primary = site?.primaryLocale
      return primary ? locales.filter(locale => locale.code === primary) : locales
    },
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
