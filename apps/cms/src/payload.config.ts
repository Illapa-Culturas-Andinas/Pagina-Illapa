import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readSmtp, smtpTransport } from '@platform/kernel/smtp'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { en } from 'payload/i18n/en'
import { es } from 'payload/i18n/es'
import { pt } from 'payload/i18n/pt'
import { buildConfig, type CollectionConfig } from 'payload'
import sharp from 'sharp'
import { brandName, cmsPublicUrl } from './shared/brand.ts'
import { Activity } from './collections/activity/index.ts'
import { Areas } from './collections/areas/index.ts'
import { Categories } from './collections/categories/index.ts'
import { Media } from './collections/media/index.ts'
import { Pages } from './collections/pages/index.ts'
import { Redirects } from './collections/redirects/index.ts'
import { Crawls } from './collections/crawls/index.ts'
import { MissingPaths } from './collections/missing-paths/index.ts'
import { Settings } from './collections/settings/index.ts'
import { Sites } from './collections/sites/index.ts'
import { Templates } from './collections/templates/index.ts'
import { Users } from './collections/users/index.ts'
import { ensurePrincipal } from './collections/users/hierarchy.ts'
import { twoFactorRequired } from './collections/users/twoFactor.ts'
import { assistantEndpoints } from './assistant/index.ts'
import { publicEndpoints } from './public/endpoints.ts'
import { wording } from './shared/wording.ts'
import { platformEndpoints } from './shared/platform.ts'
import { websEndpoints } from './shared/websPackage.ts'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const smtp = readSmtp()
// Una configuración que dejaría a todos fuera se detecta al arrancar, no al entrar.
twoFactorRequired()

/** La pestaña «API» de cada ficha es para programadores; quien carga contenido no la necesita. */
const withoutApiTab = (collection: CollectionConfig): CollectionConfig => ({
  ...collection,
  admin: { ...collection.admin, hideAPIURL: true },
})

export default buildConfig({
  secret: process.env.PAYLOAD_SECRET || '',
  // La sesión por cookie solo se acepta en peticiones que nacen del propio panel.
  csrf: [cmsPublicUrl()],
  admin: {
    user: Users.slug,
    // Sin Gravatar: el panel no envía a un tercero la huella del correo de cada cuenta.
    avatar: 'default',
    importMap: { baseDir: dirname },
    dateFormat: 'd MMM yyyy, HH:mm',
    meta: { titleSuffix: ` · ${brandName()} CMS` },
    // El selector de sitio vive en la cabecera, junto al perfil.
    components: {
      actions: ['/admin/site/SiteSelector#SiteSelector', '/admin/assistant/Dock#AssistantToggle'],
      providers: ['/admin/assistant/Provider#AssistantProvider', '/admin/shared/BackButton#BackButton'],
      beforeLogin: ['/admin/account/TotpLoginField#TotpLoginField'],
      Nav: '/admin/nav/Nav#Nav',
      views: {
        dashboard: { Component: '/admin/dashboard/Home#Home' },
        inquiries: { Component: '/admin/inquiries/Inquiries#InquiriesView', path: '/consultas' },
        claims: { Component: '/admin/claims/Claims#ClaimsView', path: '/reclamaciones' },
        keys: { Component: '/admin/keys/Keys#KeysView', path: '/claves-api' },
        seo: { Component: '/admin/seo/Seo#SeoView', path: '/seo' },
        uses: { Component: '/admin/keys/Uses#UsesView', path: '/uso-api' },
        improve: { Component: '/admin/seo/Improve#ImproveView', path: '/mejorar-seo' },
        // Pública: es el destino del enlace de invitación (collections/users/invitation.ts).
        createPassword: { Component: '/admin/account/CreatePassword#CreatePasswordView', path: '/crear-contrasena' },
      },
      graphics: { Logo: '/admin/shared/Brand#Logo', Icon: '/admin/shared/Brand#Icon' },
    },
  },
  // El panel se muestra en el idioma del sitio activo.
  i18n: { fallbackLanguage: 'es', supportedLanguages: { es, en, pt }, translations: wording },
  collections: [
    Pages,
    Categories,
    Templates,
    Media,
    Redirects,
    Users,
    Areas,
    Sites,
    Crawls,
    MissingPaths,
    Activity,
  ].map(withoutApiTab),
  globals: [Settings],
  // Publicación programada: el servidor revisa cada minuto si hay páginas por publicar.
  jobs: { autoRun: [{ cron: '* * * * *', queue: 'default', limit: 20 }] },
  endpoints: [...publicEndpoints, ...platformEndpoints, ...websEndpoints, ...assistantEndpoints],
  // Correo (recuperación de contraseña). Sin SMTP_HOST no se envía nada: Payload lo deja en el registro.
  email: smtp
    ? nodemailerAdapter({
        defaultFromAddress: smtp.from ?? 'no-reply@localhost',
        defaultFromName: `${brandName()} CMS`,
        skipVerify: true, // el CMS arranca aunque el servidor de correo no responda en ese momento
        // Con un servidor de correo que no responde, quien entra recibe el error en segundos.
        transportOptions: {
          ...smtpTransport(smtp),
          connectionTimeout: 8000,
          greetingTimeout: 8000,
          socketTimeout: 8000,
        },
      })
    : undefined,
  // PRINCIPAL_ADMIN_EMAIL: la cuenta que manda sobre las demás.
  onInit: ensurePrincipal,
  editor: lexicalEditor(),
  // El esquema solo cambia con migraciones versionadas (`push: false`).
  db: postgresAdapter({
    push: false,
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString: process.env.DATABASE_URL || '',
      connectionTimeoutMillis: 5000,
      // Una consulta colgada o una transacción abandonada no retienen una conexión para siempre.
      // DB_STATEMENT_TIMEOUT_MS=0 lo desactiva (las migraciones pueden tardar más).
      statement_timeout: Math.max(0, Number(process.env.DB_STATEMENT_TIMEOUT_MS ?? 30_000) || 0),
      idle_in_transaction_session_timeout: 60_000,
    },
  }),
  sharp,
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
})
