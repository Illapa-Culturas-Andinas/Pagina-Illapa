import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { waitForAdminShell } from './editorial-context'

const password = process.env.ILLAPA_TER45_PASSWORD ?? ''
const adminEmail = process.env.ILLAPA_TER45_ADMIN_EMAIL ?? 'ter45-admin@example.test'
test.skip(!password || process.env.TER45_PANEL !== '1', 'Requiere el CMS TER-45 y una base desechable.')

const suffix = randomUUID().slice(0, 8)
const email = `accesos-${suffix}@example.test`
const siteName = `Perú ${suffix}`
const siteKey = `accesos-es-${suffix}`
const secondSite = `accesos-en-${suffix}`
const thirdSite = `accesos-pt-${suffix}`
const roleName = `Lectura ${suffix}`
const globalName = `Revisión de plantillas ${suffix}`
let account: number, membership: number, grant: number

test.beforeAll(async ({ request }) => {
  const signedIn = await request.post('/api/users/login', { data: { email: adminEmail, password } })
  expect(signedIn.status()).toBe(200)
  const { token } = await signedIn.json()
  async function create(collection: string, data: object) {
    const response = await request.post(`/api/${collection}`, { data, headers: { authorization: 'JWT ' + token } })
    expect(response.status(), collection).toBe(201)
    return (await response.json()).doc.id as number
  }
  account = await create('users', { email, password })
  const site = await create('sites', { siteId: siteKey, name: siteName, primaryLocale: 'es', status: 'active' })
  const siteEn = await create('sites', { siteId: secondSite, name: `English ${suffix}`, primaryLocale: 'en', status: 'active' })
  await create('sites', { siteId: thirdSite, name: `Português ${suffix}`, primaryLocale: 'pt', status: 'active' })
  const role = await create('authorization-roles', { name: roleName, scope: 'site', capabilities: ['pages.read'] })
  const globalRole = await create('authorization-roles', { name: globalName, scope: 'global', capabilities: ['templates.review'] })
  membership = await create('site-memberships', { user: account, site, authorizationRole: role })
  await create('site-memberships', { user: account, site: siteEn, role: 'publisher' })
  grant = await create('global-grants', { user: account, role: globalRole })
})

async function login(page: Page, user = adminEmail) {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(user)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await waitForAdminShell(page)
}

test('identifica actores, destinatarios y registros de acceso', async ({ page }) => {
  await login(page)
  await page.goto('/admin/personas/auditoria')
  const audit = page.getByRole('region', { name: 'Cambios recientes de acceso' })
  await expect(audit.getByText(`membresía #${membership}`, { exact: true })).toBeVisible()
  await expect(audit.getByText(`concesión global #${grant}`, { exact: true })).toBeVisible()
  await expect(audit.getByText(roleName, { exact: true }).first()).toBeVisible()
  await expect(audit.getByText(adminEmail, { exact: true }).first()).toBeVisible()
  await expect(audit.getByText(email, { exact: true }).first()).toBeVisible()
})

test('indica el origen del permiso efectivo y conserva el ámbito', async ({ page }) => {
  await login(page)
  await page.goto('/admin/personas/consulta')
  await page.getByLabel('Correo de la persona').fill(email)
  await page.getByLabel('Sitio', { exact: true }).selectOption(siteKey)
  await page.getByRole('button', { name: 'Consultar permisos' }).click()
  await expect(page.getByText('Leer páginas', { exact: true })).toBeVisible()
  await expect(page.getByText(`Rol ${roleName} · membresía #${membership}`, { exact: true })).toBeVisible()
  await expect(page.getByText(`Rol ${globalName} · concesión #${grant}`, { exact: true })).toBeVisible()
  await expect(page.getByText('Publicar plantillas', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Publicar versiones aprobadas', { exact: true })).toHaveCount(0)
  await page.getByLabel('Sitio', { exact: true }).selectOption(secondSite)
  await page.getByRole('button', { name: 'Consultar permisos' }).click()
  await expect(page.getByText('Publicar versiones aprobadas', { exact: true })).toBeVisible()
  await expect(page.getByText(`Rol ${roleName} · membresía #${membership}`, { exact: true })).toHaveCount(0)
  await page.getByLabel('Sitio', { exact: true }).selectOption(thirdSite)
  await page.getByRole('button', { name: 'Consultar permisos' }).click()
  await expect(page.getByRole('heading', { name: `Permisos en Português ${suffix}` })).toBeVisible()
  await expect(page.getByText('Sin permisos efectivos.', { exact: true })).toBeVisible()
  await expect(page.getByText(`Rol ${globalName} · concesión #${grant}`, { exact: true })).toBeVisible()
})

test('abre accesos e historial desde una cuenta', async ({ page }) => {
  await login(page)
  await page.goto(`/admin/collections/users/${account}`)
  const links = page.getByRole('navigation', { name: 'Accesos de la cuenta' })
  await links.getByRole('link', { name: 'Accesos por sitio' }).click()
  await expect(page.getByText(roleName, { exact: true })).toBeVisible()
  await expect(page.locator('tr[data-id]')).toHaveCount(2)
  await page.goto(`/admin/collections/site-memberships/${membership}`)
  await expect(page.getByRole('region', { name: 'Contexto del acceso' })).toContainText(siteName)
  await expect(page.getByRole('region', { name: 'Contexto del acceso' })).toContainText(email)
  await page.goto(`/admin/collections/users/${account}`)
  await links.getByRole('link', { name: 'Permisos globales' }).click()
  await expect(page.getByText(globalName, { exact: true })).toBeVisible()
  await expect(page.locator('tr[data-id]')).toHaveCount(1)
  await page.goBack()
  await links.getByRole('link', { name: 'Historial de acceso' }).click()
  await expect(page.getByRole('heading', { name: 'Auditoría de accesos' })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`cuenta=${account}`))
})

test('busca cuentas y explica las capacidades al crear un rol', async ({ page }) => {
  await login(page)
  await page.goto('/admin/collections/users/create')
  await page.locator('input[name="email"]').fill(`alta-${suffix}@example.test`)
  await page.locator('input[name="password"]').fill(password)
  await page.locator('input[name="confirm-password"]').fill(password)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await page.waitForURL(/\/admin\/collections\/users\/\d+$/)
  await page.goto('/admin/collections/users')
  await page.locator('#search-filter-input').fill(email)
  await expect(page.getByRole('row').filter({ hasText: email })).toHaveCount(1)
  await expect(page.locator('tr[data-id]')).toHaveCount(1)
  await page.goto('/admin/collections/authorization-roles/create')
  await page.locator('#field-name').fill(`Rol de plantillas ${suffix}`)
  await page.locator('#field-scope input').fill('Global')
  await page.getByRole('option', { name: 'Global', exact: true }).and(page.locator('[role="option"]')).click()
  const review = page.getByRole('checkbox', { name: 'Revisar plantillas (aprobar, rechazar, devolver)', exact: true })
  await expect(review).toHaveAccessibleDescription(/Global.*Acciones.*Condiciones.*independiente/)
  await expect(page.getByRole('checkbox', { name: 'Leer páginas', exact: true })).toHaveCount(0)
  await review.focus()
  await page.keyboard.press('Space')
  await expect(review).toBeChecked()
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await page.waitForURL(/\/admin\/collections\/authorization-roles\/\d+$/)
  await page.reload()
  await expect(review).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Publicar plantillas', exact: true })).not.toBeChecked()
})

test('envía al inicio de sesión las consultas anónimas', async ({ page }) => {
  await page.goto('/admin/personas/auditoria')
  await expect(page).toHaveURL(/\/admin\/login/)
  await page.goto('/admin/personas/consulta')
  await expect(page).toHaveURL(/\/admin\/login/)
})

test('deniega la consulta y la auditoría a un miembro con acceso de sitio', async ({ page }) => {
  await login(page, email)
  const unauthorizedCreate = await page.request.post('/api/users', { data: { email: `sin-alta-${suffix}@example.test`, password } })
  expect(unauthorizedCreate.status()).toBe(403)
  await page.goto(`/admin/personas/consulta?email=${adminEmail}&site=${siteKey}`)
  await expect(page.getByRole('alert').filter({ hasText: 'No tiene acceso a la consulta' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Permisos efectivos' })).toHaveCount(0)
  await page.goto(`/admin/personas/auditoria?cuenta=${account}`)
  await expect(page.getByRole('alert').filter({ hasText: 'No tiene acceso a la auditoría' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Cambios recientes de acceso' })).toHaveCount(0)
})
