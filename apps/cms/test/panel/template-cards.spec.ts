import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { waitForAdminShell } from './editorial-context'

/** U1: derivation and promotion are separate cards on one view. After the server confirms one
 * operation its card returns to its base state, so leaving never raises a false "unsaved
 * changes" notice, while the other card keeps its pending work. A failed operation keeps its input. */
test.skip(process.env.UNIFIED_E2E !== '1', 'Requires the disposable unified fixture')
test.describe.configure({ mode: 'serial' })
const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const origin = new URL(process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3001').origin
const stamp = Date.now().toString(36)
const pageTitle = `Tarjetas página ${stamp}`
const lexical = { root: { type: 'root', direction: 'ltr', format: '', indent: 0, version: 1, children: [
  { type: 'paragraph', direction: 'ltr', format: '', indent: 0, version: 1, children: [{ type: 'text', text: 'Cuerpo', version: 1, detail: 0, format: 0, mode: 'normal', style: '' }] }] } }

let context: BrowserContext, page: Page
const templates: Record<string, string> = {}
async function post(url: string, data: object) {
  const response = await context.request.post(url, { data, headers: { Origin: origin } })
  expect(response.status(), `${url} ${(await response.text()).slice(0, 160)}`).toBe(200)
  return await response.json() as Record<string, string | number>
}
test.beforeAll(async ({ browser }) => {
  context = await browser.newContext()
  expect((await context.request.post('/api/users/login', { data: { email: `${prefix}-admin@example.test`, password } })).status()).toBe(200)
  const { actor } = await (await context.request.get('/api/editorial/active-site')).json() as { actor: string }
  await post('/api/editorial/active-site', { siteId: 'illapa-es', expectedActor: actor })
  const created = await post('/api/pages/editorial', { action: 'create', siteId: 'illapa-es', content: { title: pageTitle } })
  const content = { title: pageTitle, slug: `tarjetas-${stamp}`, summary: 'Resumen', body: lexical, seo: { title: pageTitle, description: 'Descripción', indexIntent: 'noindex' },
    sections: [{ blockType: 'heading', text: 'Encabezado local' }] }
  const edited = await post('/api/pages/editorial', { action: 'edit', id: created.id, expectedVersion: created.version, content })
  await post('/api/pages/editorial', { action: 'publish-direct', id: edited.id, expectedVersion: edited.version })
  for (const name of ['a', 'b']) {
    const title = `Destino ${name} ${stamp}`
    await post('/api/templates/command', { action: 'create', content: { title, mode: 'flexible', slots: [{ type: 'faq', label: 'Dudas' }] } })
    templates[name] = title
  }
  page = await context.newPage()
})
test.afterAll(async () => { await context.close() })

const derive = () => ({ site: page.locator('#derive-site'), page: page.locator('#derive-page'), title: page.locator('#derive-title-input') })
const promote = () => ({ site: page.locator('#promote-site'), page: page.locator('#promote-page'), instance: page.locator('#promote-instance'),
  template: page.locator('#promote-template'), label: page.locator('#promote-label') })
const dialog = () => page.getByRole('dialog', { name: 'Cambios sin guardar' })

async function open() {
  await page.goto('/admin/plantillas?vista=desde-pagina')
  await waitForAdminShell(page)
  await expect(derive().site).toBeVisible()
}
async function pick(select: ReturnType<Page['locator']>, text: string) {
  await expect(select.locator('option', { hasText: text })).toHaveCount(1)
  await select.selectOption({ label: await select.locator('option', { hasText: text }).first().textContent() ?? text })
}
async function fillDerive(title: string) {
  await derive().site.selectOption('illapa-es'); await pick(derive().page, pageTitle); await derive().title.fill(title)
}
async function fillPromote(target: string) {
  await promote().site.selectOption('illapa-es'); await pick(promote().page, pageTitle)
  await expect(promote().instance.locator('option')).not.toHaveCount(1)
  await promote().instance.selectOption({ index: 1 })
  await pick(promote().template, target); await promote().label.fill(`Etiqueta ${stamp}`)
}
const saveDerive = () => page.getByRole('button', { name: 'Crear plantilla en borrador', exact: true }).click()
const savePromote = () => page.getByRole('button', { name: 'Preparar incorporación', exact: true }).click()
async function openSidebar() {
  const menu = page.getByRole('button', { name: 'Abrir Menú', exact: true })
  if (await menu.isVisible()) await menu.click()
}
async function leaveCleanly() {
  await openSidebar()
  const modules = page.getByRole('navigation', { name: 'Módulos principales' })
  const group = modules.getByRole('button', { name: 'Plantillas', exact: true })
  if (await group.getAttribute('aria-expanded') !== 'true') await group.click()
  await modules.getByRole('link', { name: 'Todas las plantillas', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/plantillas$/)
  await expect(dialog()).not.toBeVisible()
}

test('derivación primero, promoción después: cada tarjeta se limpia al confirmarse y salir no avisa', async () => {
  await open()
  await fillDerive(`Derivada A ${stamp}`); await fillPromote(templates.a)
  await saveDerive()
  await expect(page.getByText('Plantilla creada en borrador')).toBeVisible()
  await expect(derive().title).toHaveValue('')           // base state after the server's confirmation
  await expect(promote().label).toHaveValue(`Etiqueta ${stamp}`) // the other card keeps its work
  await expect(page).toHaveURL(/vista=desde-pagina/)
  await savePromote()
  await expect(page.getByText(/Incorporación preparada/)).toBeVisible()
  await leaveCleanly()
})

test('promoción primero, derivación después (orden inverso)', async () => {
  await open()
  await fillDerive(`Derivada B ${stamp}`); await fillPromote(templates.b)
  await savePromote()
  await expect(page.getByText(/Incorporación preparada/)).toBeVisible()
  await expect(promote().label).toHaveValue('')
  await expect(derive().title).toHaveValue(`Derivada B ${stamp}`)
  await saveDerive()
  await expect(page.getByText('Plantilla creada en borrador')).toBeVisible()
  await leaveCleanly()
})

test('una operación fallida conserva sus cambios y la salida los protege', async () => {
  await open()
  const title = `Derivada C ${stamp}`
  await fillDerive(title)
  let failing = true
  await page.route('**/api/templates/command', async route => {
    if (failing) await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'Fallo simulado' }] }) })
    else await route.continue()
  })
  await saveDerive()
  await expect(page.getByRole('alert').filter({ hasText: 'Fallo simulado' })).toBeVisible()
  await expect(derive().title).toHaveValue(title)
  await openSidebar()
  const modules = page.getByRole('navigation', { name: 'Módulos principales' })
  const group = modules.getByRole('button', { name: 'Plantillas', exact: true })
  if (await group.getAttribute('aria-expanded') !== 'true') await group.click()
  await modules.getByRole('link', { name: 'Todas las plantillas', exact: true }).click()
  await expect(dialog()).toBeVisible()
  await dialog().getByRole('button', { name: 'Continuar editando', exact: true }).click()
  failing = false
  await saveDerive()
  await expect(page.getByText('Plantilla creada en borrador')).toBeVisible()
})
