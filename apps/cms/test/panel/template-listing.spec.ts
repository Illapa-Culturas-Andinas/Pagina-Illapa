import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { waitForAdminShell } from './editorial-context'

/** M1 de la auditoría externa del PR #29: `/admin/plantillas` es sólo el
 * listado; el formulario vacío exige `?vista=nuevo`. Los datos se crean por la
 * misma vía autorizada que usa el panel (`POST /api/templates/command`). */
test.skip(process.env.UNIFIED_E2E !== '1', 'Requires the disposable unified fixture')
const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const origin = new URL(process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3001').origin
const stamp = Date.now().toString(36)
const title = `Plantilla de listado ${stamp}`

let context: BrowserContext, page: Page
test.describe.configure({ mode: 'serial' })
test.beforeAll(async ({ browser }) => {
  context = await browser.newContext()
  expect((await context.request.post('/api/users/login', { data: { email: `${prefix}-admin@example.test`, password } })).status()).toBe(200)
  page = await context.newPage()
})
test.afterAll(async () => { await context.close() })

const listing = () => page.getByRole('heading', { level: 2, name: 'Todas las plantillas' })
const newForm = () => page.getByRole('heading', { level: 2, name: 'Nueva plantilla' })
async function open(path: string) {
  await page.goto(path)
  await waitForAdminShell(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Plantillas globales' })).toBeVisible()
}
async function expectListingOnly() {
  await expect(listing()).toBeVisible()
  await expect(newForm()).toHaveCount(0)
  await expect(page.locator('#template-title')).toHaveCount(0)
  await expect(page.locator('#derive-site, #promote-site'), 'ni derivación ni promoción en el listado').toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Guardar borrador de plantilla', exact: true })).toHaveCount(0)
}

test('listado vacío: sin plantillas que coincidan no aparece ningún formulario nuevo', async () => {
  await open('/admin/plantillas')
  await expectListingOnly()
  await page.getByLabel('Buscar plantilla', { exact: true }).fill(`sin-coincidencias-${stamp}`)
  await expect(page.getByText('No se encontraron plantillas.')).toBeVisible()
  await expectListingOnly()
})

test('listado poblado, creación explícita, selección, recarga y regreso contextual', async () => {
  const created = await context.request.post('/api/templates/command', { headers: { Origin: origin },
    data: { action: 'create', content: { title, mode: 'flexible', slots: [{ type: 'faq', label: 'Dudas' }] } } })
  expect(created.status()).toBe(200)
  const { id } = await created.json() as { id: string }

  await open('/admin/plantillas')
  await expectListingOnly()
  await expect(page.getByRole('row').filter({ has: page.getByRole('button', { name: title, exact: true }) })).toHaveCount(1)
  // La acción de la cabecera abre la creación explícita; el listado deja de mostrarse.
  await page.getByRole('button', { name: 'Nueva plantilla', exact: true }).click()
  await expect(page).toHaveURL(/vista=nuevo/)
  await expect(newForm()).toBeVisible()
  await expect(page.locator('#template-title')).toHaveValue('')
  await expect(listing()).toHaveCount(0)
  await page.reload()
  await waitForAdminShell(page)
  await expect(newForm()).toBeVisible()
  await expect(listing()).toHaveCount(0)

  // Atrás vuelve al listado puro; seleccionar una plantilla abre su edición por id.
  await page.goBack()
  await expectListingOnly()
  await page.getByRole('button', { name: title, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`[?&]id=${id}(&|$)`))
  await expect(page.locator('#template-title')).toHaveValue(title)
  await expect(page.getByRole('heading', { level: 2, name: 'Estructura del borrador' })).toBeVisible()
  await page.reload()
  await waitForAdminShell(page)
  await expect(page.locator('#template-title')).toHaveValue(title)
  // El regreso contextual conduce al listado sin formulario nuevo.
  await page.getByRole('link', { name: 'Volver a Todas las plantillas', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/plantillas$/)
  await expectListingOnly()
})

test('vistas derivar y revisión no abren un formulario nuevo', async () => {
  await open('/admin/plantillas?vista=desde-pagina')
  await expect(page.locator('#derive-site')).toBeVisible()
  await expect(newForm()).toHaveCount(0)
  await expect(page.locator('#template-title')).toHaveCount(0)
  await open('/admin/plantillas?vista=revision')
  await expect(page.getByRole('heading', { level: 2, name: 'Plantillas pendientes de decisión' })).toBeVisible()
  await expect(newForm()).toHaveCount(0)
  await expect(page.locator('#template-title')).toHaveCount(0)
})

test('los cambios sin guardar de un formulario nuevo no reaparecen tras descartarlos', async () => {
  await open('/admin/plantillas?vista=nuevo')
  await page.locator('#template-title').fill(`Descartada ${stamp}`)
  await page.getByRole('button', { name: 'Crear desde página', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Cambios sin guardar' })).toBeVisible()
  await page.getByRole('button', { name: 'Descartar y continuar', exact: true }).click()
  await expect(page).toHaveURL(/vista=desde-pagina/)
  await page.getByRole('button', { name: 'Nueva plantilla', exact: true }).click()
  await expect(page).toHaveURL(/vista=nuevo/)
  await expect(page.locator('#template-title')).toHaveValue('')
  await expect(page.getByRole('dialog', { name: 'Cambios sin guardar' })).not.toBeVisible()
})
