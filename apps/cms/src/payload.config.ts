import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { en } from 'payload/i18n/en'
import { es } from 'payload/i18n/es'
import { pt } from 'payload/i18n/pt'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { brandName } from './shared/brand.ts'
import { Activity } from './collections/activity/index.ts'
import { Categories } from './collections/categories/index.ts'
import { Media } from './collections/media/index.ts'
import { Pages } from './collections/pages/index.ts'
import { Redirects } from './collections/redirects/index.ts'
import { Settings } from './collections/settings/index.ts'
import { Sites } from './collections/sites/index.ts'
import { Templates } from './collections/templates/index.ts'
import { Users } from './collections/users/index.ts'
import { assistantEndpoints } from './assistant/index.ts'
import { claimEndpoints } from './claims/index.ts'
import { inquiryEndpoints } from './inquiries/index.ts'
import { publicEndpoints } from './public/endpoints.ts'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export default buildConfig({
  secret: process.env.PAYLOAD_SECRET || '',
  // La sesión por cookie solo se acepta en peticiones que nacen del propio panel.
  csrf: [(process.env.CMS_PUBLIC_URL || 'http://localhost:3001').replace(/\/+$/, '')],
  admin: {
    user: Users.slug,
    importMap: { baseDir: dirname },
    meta: { titleSuffix: ` · ${brandName()} CMS` },
    // El selector de sitio vive en la cabecera, junto al perfil.
    components: {
      actions: ['/admin/site/SiteSelector#SiteSelector'],
      beforeLogin: ['/admin/account/TotpLoginField#TotpLoginField'],
      beforeDashboard: ['/admin/dashboard/Welcome#Welcome'],
      afterNavLinks: [
        '/admin/assistant/Assistant#AssistantLink',
        '/admin/inquiries/Inquiries#InquiriesLink',
        '/admin/claims/Claims#ClaimsLink',
      ],
      views: {
        inquiries: { Component: '/admin/inquiries/Inquiries#InquiriesView', path: '/consultas' },
        claims: { Component: '/admin/claims/Claims#ClaimsView', path: '/reclamaciones' },
        assistant: { Component: '/admin/assistant/Assistant#AssistantView', path: '/asistente' },
      },
      graphics: { Logo: '/admin/shared/Brand#Logo', Icon: '/admin/shared/Brand#Icon' },
    },
  },
  // El panel se muestra en el idioma del sitio activo.
  i18n: { fallbackLanguage: 'es', supportedLanguages: { es, en, pt } },
  collections: [Pages, Categories, Templates, Media, Redirects, Users, Sites, Activity],
  globals: [Settings],
  // Publicación programada: el servidor revisa cada minuto si hay páginas por publicar.
  jobs: { autoRun: [{ cron: '* * * * *', queue: 'default', limit: 20 }] },
  endpoints: [...publicEndpoints, ...inquiryEndpoints, ...claimEndpoints, ...assistantEndpoints],
  // Correo (recuperación de contraseña). Sin SMTP_HOST no se envía nada: Payload lo deja en el registro.
  email: process.env.SMTP_HOST
    ? nodemailerAdapter({
        defaultFromAddress: process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@localhost',
        defaultFromName: `${brandName()} CMS`,
        skipVerify: true, // el CMS arranca aunque el servidor de correo no responda en ese momento
        transportOptions: {
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: process.env.SMTP_PORT === '465',
          auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
        },
      })
    : undefined,
  editor: lexicalEditor(),
  // El esquema solo cambia con migraciones versionadas (`push: false`).
  db: postgresAdapter({
    push: false,
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: { connectionString: process.env.DATABASE_URL || '', connectionTimeoutMillis: 5000 },
  }),
  sharp,
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
})
