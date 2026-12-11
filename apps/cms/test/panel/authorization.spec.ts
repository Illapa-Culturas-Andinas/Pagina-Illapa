import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { editorialSection as tab, openNewEditorial, selectSite } from './editorial-context'

const password = process.env.ILLAPA_TER45_PASSWORD ?? ''
const adminEmail = process.env.ILLAPA_TER45_ADMIN_EMAIL ?? 'ter45-admin@example.test'
test.skip(!password || process.env.TER45_PANEL !== '1', 'Requiere el CMS TER-45 y una base desechable.')
test.describe.configure({ mode: 'serial' })
const ref = 'panel-' + randomUUID().slice(0, 8)
const email = ref + '@example.test'
const directTitle = 'Página directa ' + ref
const sites = (['en', 'es', 'pt'] as const).map(locale => ({ siteId: ref + '-' + locale, name: 'Illapa ' + ref + ' ' + locale.toUpperCase(), primaryLocale: locale }))

test.beforeAll(async ({ request }) => {
  const session = await request.post('/api/users/login', { data: { email: adminEmail, password } })
  expect(session.status()).toBe(200)
  const { token } = await session.json() as { token: string }
  for (const site of sites) {
    const response = await request.post('/api/sites', {
      data: { ...site, status: 'active' }, headers: { authorization: 'JWT ' + token },
    })
    expect(response.status()).toBe(201)
  }
})

async function login(page: Page) {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(adminEmail)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await expect(page.getByTestId('site-selector')).not.toHaveValue('', { timeout: 30000 })
}

async function selectField(page: Page, field: string, text: string) {
  const input = page.locator(`#field-${field} input`)
  await input.fill(text)
  await page.getByRole('option', { name: text, exact: true }).and(page.locator('[role="option"]')).click()
}

async function saveDraft(page: Page) {
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible({ timeout: 30000 })
}

async function publishDirect(page: Page) {
  await page.getByRole('button', { name: 'Publicación', exact: true }).click()
  const publication = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/editorial') &&
    response.request().method() === 'POST' && response.request().postDataJSON()?.action === 'publish-direct')
  await page.getByRole('button', { name: 'Publicar directamente', exact: true }).click()
  expect((await publication).status()).toBe(200)
  await expect(page.getByText('Estado: Publicada', { exact: true })).toBeVisible({ timeout: 30000 })
  await expect(page.getByRole('region', { name: 'Revisión y publicación' })).toContainText('Versión publicada vigente')
}

test('administrador sin membresías publica la revisión guardada en un sitio', async ({ page }) => {
  await login(page)
  const modules = page.getByRole('navigation', { name: 'Módulos principales' })
  const templateResponse = await page.request.get('/api/templates')
  // TER-43: modules are expandable groups (buttons); submodules are links.
  await expect(modules.getByRole('button')).toHaveText(templateResponse.ok() ?
    ['Usuarios', 'Categorías', 'Páginas', 'Plantillas', 'Componentes', 'Configuración'] : ['Usuarios', 'Categorías', 'Páginas', 'Componentes', 'Configuración'])
  for (const site of sites) {
    await selectSite(page, site.siteId)
    await expect(page.getByTestId('site-selector-meta')).toContainText(site.siteId)
  }
  await selectSite(page, sites[1].siteId)
  await openNewEditorial(page, 'categories')
  const categoryTitle = 'Categoría de prueba ' + ref
  await page.locator('[id="title"]').fill(categoryTitle)
  await page.locator('[id="slug"]').fill('cat-' + ref)
  await saveDraft(page)
  await publishDirect(page)

  await openNewEditorial(page, 'pages')
  await page.locator('[id="title"]').fill(directTitle)
  await page.locator('[id="summary"]').fill('Resumen del borrador')
  await page.locator('[id="body"]').fill('Texto sintético para verificación')
  await page.locator('[id="slug"]').fill('pagina-' + ref)
  await page.getByRole('button', { name: 'SEO y relaciones', exact: true }).click()
  await page.locator('[id="seo.title"]').fill(directTitle)
  await page.locator('[id="seo.description"]').fill('Descripción sintética')
  await page.locator('[id="seo.indexIntent"]').selectOption('noindex')
  await tab(page, 'Contenido')
  await saveDraft(page)
  await page.locator('[id="summary"]').fill('Resumen de la revisión publicada')
  await saveDraft(page)
  await publishDirect(page)
  await tab(page, 'Historial y dependencias')
  await expect(page.getByText('Publicación directa · ' + adminEmail + ' · versión')).toBeVisible()
  await expect(page.getByText(/SHA-256 [a-f0-9]{64}/)).toBeVisible()
})

test('los cambios de membresía actualizan los permisos y la revocación los retira', async ({ page, playwright }) => {
  await login(page)
  const created = await page.request.post('/api/users', { data: { email, password } })
  expect(created.status()).toBe(201)
  const { doc: { id: accountId } } = await created.json() as { doc: { id: number } }
  for (const role of ['administrator', 'member']) {
    const change = await page.request.patch('/api/users/' + accountId, { data: { role } })
    expect(change.status()).toBe(200)
  }
  const roleName = 'Consulta ' + ref
  await page.goto('/admin/collections/authorization-roles/create')
  await page.locator('#field-name').fill(roleName)
  await selectField(page, 'scope', 'Por sitio')
  await page.getByRole('checkbox', { name: 'Leer páginas', exact: true }).check()
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await page.waitForURL(/\/admin\/collections\/authorization-roles\/\d+$/)
  await page.goto('/admin/collections/site-memberships/create')
  await selectField(page, 'user', email)
  await selectField(page, 'site', sites[1].name)
  await selectField(page, 'authorizationRole', roleName)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await page.waitForURL(/\/admin\/collections\/site-memberships\/\d+$/)
  const membership = page.url()
  const memberRequest = await playwright.request.newContext({ baseURL: new URL(page.url()).origin })
  try {
    const session = await memberRequest.post('/api/users/login', { data: { email, password } })
    expect(session.status()).toBe(200)
    const { token } = await session.json() as { token: string }
    const access = () => memberRequest.get('/api/editorial/workspace?siteId=' + sites[1].siteId, { headers: { authorization: 'JWT ' + token } })
    expect((await access()).status()).toBe(200)
    await selectField(page, 'authorizationRole', 'Editor')
    const saved = page.waitForResponse(response => response.url().includes('/api/site-memberships/') && response.request().method() === 'PATCH')
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    expect((await saved).status()).toBe(200)
    // TER-43: the access audit and the permissions query have their own routes.
    await page.goto('/admin/personas/auditoria')
    const audit = page.getByRole('region', { name: 'Cambios recientes de acceso' })
    await expect(audit.getByRole('listitem').filter({ hasText: `Alta de cuenta #${accountId}` })).toContainText(email)
    await expect(audit.getByRole('listitem').filter({ hasText: `Cambio de cuenta #${accountId} (rol de sistema)` })).toHaveCount(2)
    await page.goto('/admin/personas/consulta')
    await page.getByLabel('Correo de la persona').fill(email)
    await page.getByLabel('Sitio', { exact: true }).selectOption(sites[1].siteId)
    await page.getByRole('button', { name: 'Consultar permisos' }).click()
    await expect(page.getByText('Crear borradores', { exact: true })).toBeVisible()
    await page.goto('/admin/collections/site-memberships')
    const id = membership.split('/').at(-1)
    const row = page.locator(`tr[data-id="${id}"]`)
    await row.locator('.select-row__checkbox input').check()
    await page.locator('.delete-documents__toggle').click()
    await page.locator('#confirm-action').click()
    await expect(row).toHaveCount(0)
    expect((await access()).status()).toBe(403)
  } finally {
    await memberRequest.dispose()
  }
})
