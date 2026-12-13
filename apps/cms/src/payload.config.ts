import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { en } from 'payload/i18n/en'
import { es } from 'payload/i18n/es'
import { pt } from 'payload/i18n/pt'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { Activity } from './collections/Activity'
import { Categories } from './collections/Categories'
import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { Sites } from './collections/Sites'
import { Templates } from './collections/Templates'
import { Users } from './collections/Users'
import { publicEndpoints } from './public/endpoints'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export default buildConfig({
  secret: process.env.PAYLOAD_SECRET || '',
  admin: {
    user: Users.slug,
    importMap: { baseDir: dirname },
    meta: { titleSuffix: ' · Illapa CMS' },
    // El selector de sitio vive en la cabecera, junto al perfil.
    components: {
      actions: ['/admin/SiteSelector#SiteSelector'],
      beforeDashboard: ['/admin/Welcome#Welcome'],
      graphics: { Logo: '/admin/Brand#Logo', Icon: '/admin/Brand#Icon' },
    },
  },
  // El panel se muestra en el idioma del sitio activo.
  i18n: { fallbackLanguage: 'es', supportedLanguages: { es, en, pt } },
  collections: [Pages, Categories, Templates, Media, Users, Sites, Activity],
  endpoints: publicEndpoints,
  editor: lexicalEditor(),
  // El esquema solo cambia con migraciones versionadas (`push: false`).
  db: postgresAdapter({ push: false, migrationDir: path.resolve(dirname, 'migrations'), pool: { connectionString: process.env.DATABASE_URL || '', connectionTimeoutMillis: 5000 } }),
  sharp,
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
})
