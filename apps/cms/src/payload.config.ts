import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildConfig, type Config } from 'payload'
import { es } from 'payload/i18n/es'
import sharp from 'sharp'
import { Media } from './collections/Media'
import { Sites } from './collections/Sites'
import { Users } from './collections/Users'
import { SiteMemberships } from './collections/SiteMemberships'
import { safeLoggerOptions } from './logging/safeLogger'
import { editorialCollection } from './editorial/collection'
import { contentFields, contentTypes } from './collections/content/fields'
import { workspace } from './editorial/workspace'
import { publicHome } from './public/home'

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
      views: { editorial: { Component: '/admin/EditorialView#EditorialView', path: '/editorial' } },
    },
  },
  collections: [Users, Media, Sites, SiteMemberships, ...contentTypes.map(type => editorialCollection(type, contentFields(type)))],
  endpoints: [
    { path: '/editorial/workspace', method: 'get', handler: workspace },
    { path: '/public/home', method: 'get', handler: publicHome },
  ],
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
  db: postgresAdapter({
    push: false,
    pool: {
      connectionString: process.env.DATABASE_URL || '',
    },
  }),
  sharp,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  plugins: [],
} }

export default buildConfig(createCMSConfig())
