import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { editorialSection as tab, openModule, openNewEditorial, selectEditorialDocument, selectSite } from './editorial-context'

const password = process.env.ILLAPA_TER45_PASSWORD ?? ''
const adminEmail = process.env.ILLAPA_TER45_ADMIN_EMAIL ?? 'ter45-admin@example.test'
test.skip(!password || process.env.TER45_PANEL !== '1', 'Requiere el CMS TER-45 y una base desechable.')
test.describe.configure({ mode: 'serial' })
const ref = 'panel-' + randomUUID().slice(0, 8)
const email = ref + '@example.test'
const directTitle = 'Página directa ' + ref
const sites = (['en', 'es', 'pt'] as const).map(locale => ({ siteId: ref + '-' + locale, name: 'Illapa ' + ref + ' ' + locale.toUpperCase(), primaryLocale: locale }))
const siteIds = new Map<string, number>()
// HU-05: el preset Editor es global; la prueba lo devuelve a su estado al terminar.
const directCapability = 'pages.publish.direct'
let editorPreset: { id: number; capabilities: string[] } | undefined
let adminToken = ''

test.beforeAll(async ({ request }) => {
  const session = await request.post('/api/users/login', { data: { email: adminEmail, password } })
  expect(session.status()).toBe(200)
  const { token } = await session.json() as { token: string }
  adminToken = token
  for (const site of sites) {
    const response = await request.post('/api/sites', {
      data: { ...site, status: 'active' }, headers: { authorization: 'JWT ' + token },
    })
    expect(response.status()).toBe(201)
    siteIds.set(site.siteId, (await response.json() as { doc: { id: number } }).doc.id)
  }
})

test.afterAll(async ({ request }) => {
  if (!editorPreset) return
  const headers = { authorization: 'JWT ' + adminToken }
  const current = await (await request.get('/api/authorization-roles/' + editorPreset.id, { headers })).json() as { capabilities: string[] }
  if (current.capabilities.includes(directCapability) === editorPreset.capabilities.includes(directCapability)) return
  expect((await request.patch('/api/authorization-roles/' + editorPreset.id, { headers, data: { capabilities: editorPreset.capabilities } })).status()).toBe(200)
})

async function login(page: Page, account = adminEmail) {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(account)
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
  const response = await publication
  expect(response.status()).toBe(200)
  await expect(page.getByText('Estado: Publicada', { exact: true })).toBeVisible({ timeout: 30000 })
  await expect(page.getByRole('region', { name: 'Revisión y publicación' })).toContainText('Versión publicada vigente')
  return response.request().postDataJSON() as { id: string; expectedVersion: string }
}

async function draftPage(page: Page, title: string, slug: string) {
  await openNewEditorial(page, 'pages')
  await page.locator('[id="title"]').fill(title)
  await page.locator('[id="summary"]').fill('Resumen del borrador')
  await page.locator('[id="body"]').fill('Texto sintético para verificación')
  await page.locator('[id="slug"]').fill(slug)
  await page.getByRole('button', { name: 'SEO y relaciones', exact: true }).click()
  await page.locator('[id="seo.title"]').fill(title)
  await page.locator('[id="seo.description"]').fill('Descripción sintética')
  await page.locator('[id="seo.indexIntent"]').selectOption('noindex')
  await tab(page, 'Contenido')
  await saveDraft(page)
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

test('HU-05: una cuenta con el preset Editor publica directamente en EN, ES y PT y el historial lo muestra', async ({ page, browser }) => {
  test.setTimeout(360000)
  await login(page)
  const editorEmail = ref + '-editora@example.test'
  const created = await page.request.post('/api/users', { data: { email: editorEmail, password } })
  expect(created.status()).toBe(201)
  const { doc: { id: editorId } } = await created.json() as { doc: { id: number } }
  for (const site of sites) {
    const membership = await page.request.post('/api/site-memberships', { data: { user: editorId, site: siteIds.get(site.siteId), role: 'editor' } })
    expect(membership.status()).toBe(201)
  }
  const roles = await (await page.request.get('/api/authorization-roles?where[name][equals]=Editor&where[scope][equals]=site&sort=id&limit=1&depth=0')).json() as { docs: { id: number; capabilities: string[] }[] }
  editorPreset = roles.docs[0]
  expect(editorPreset, 'el preset Editor existe').toBeTruthy()
  expect(editorPreset.capabilities).not.toContain(directCapability)

  const context = await browser.newContext()
  try {
    const editor = await context.newPage()
    await login(editor, editorEmail)
    // Antes de activar: el editor guarda su borrador, pero no tiene la acción.
    await selectSite(editor, sites[0].siteId)
    await draftPage(editor, 'Página del editor ' + ref + ' EN', 'editor-' + ref + '-en')
    await editor.getByRole('button', { name: 'Publicación', exact: true }).click()
    await expect(editor.getByRole('button', { name: 'Enviar a revisión', exact: true })).toBeVisible()
    await expect(editor.getByRole('button', { name: 'Publicar directamente', exact: true })).toHaveCount(0)

    // Runbook, paso 1: el administrador (sin el rol Editor) añade la capacidad al rol.
    await page.goto('/admin/collections/authorization-roles/' + editorPreset.id)
    const capability = page.getByRole('checkbox', { name: 'Publicar páginas directamente', exact: true })
    await expect(capability).not.toBeChecked()
    await capability.check()
    const roleSaved = page.waitForResponse(response => response.url().includes('/api/authorization-roles/') && response.request().method() === 'PATCH')
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    expect((await roleSaved).status()).toBe(200)

    // Runbook, paso 2: una revisión de la política de Páginas por sitio.
    for (const site of sites) {
      await page.goto('/admin')
      await selectSite(page, site.siteId)
      await page.goto('/admin/collections/editorial-policies/create')
      await page.locator('#field-siteKey').fill(site.siteId)
      await page.locator('#field-model input').fill('Páginas')
      await page.getByRole('option', { name: 'Páginas', exact: true }).click()
      await page.locator('#field-revision').fill('1')
      await page.locator('#field-allowDirect').check()
      await page.getByRole('button', { name: 'Guardar', exact: true }).click()
      await page.waitForURL(/editorial-policies\/\d+$/)
      await expect(page.locator('#field-allowDirect')).toBeChecked()
    }

    // El editor publica directamente en cada sitio y lo ve en el historial.
    for (const site of sites) {
      await editor.goto('/admin')
      await selectSite(editor, site.siteId)
      if (site === sites[0]) {
        await openModule(editor, 'pages')
        await selectEditorialDocument(editor, 'Página del editor ' + ref + ' EN')
      } else {
        await draftPage(editor, 'Página del editor ' + ref + ' ' + site.primaryLocale.toUpperCase(), 'editor-' + ref + '-' + site.primaryLocale)
      }
      const { expectedVersion } = await publishDirect(editor)
      await tab(editor, 'Historial y dependencias')
      const decisions = editor.getByRole('heading', { name: 'Decisiones editoriales', exact: true }).locator('xpath=following-sibling::ul[1]')
      await expect(decisions.getByRole('listitem').first()).toContainText(`: Publicación directa · ${editorEmail} · versión ${expectedVersion}`)
      await expect(decisions.getByRole('listitem').first()).toContainText(/^\d{1,2} \S+ \d{4}/)
      await expect(decisions).not.toContainText('usuario #')
      await expect(editor.getByText(/SHA-256 [a-f0-9]{64}/)).toBeVisible()
    }

    // El cambio del rol queda en la Auditoría de accesos con su actor.
    await page.goto('/admin/personas/auditoria')
    const audit = page.getByRole('region', { name: 'Cambios recientes de acceso' })
    const roleChange = audit.getByRole('listitem').filter({ hasText: `#${editorPreset.id}` }).filter({ hasText: 'Editor' }).filter({ hasText: /^Cambio de / }).first()
    await expect(roleChange).toContainText(adminEmail)
  } finally {
    await context.close()
  }
})
