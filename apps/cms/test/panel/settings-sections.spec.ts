import { expect, test, type Page } from '@playwright/test'
import { openEditorial, selectSite, waitForAdminShell } from './editorial-context'

test.skip(process.env.UNIFIED_E2E !== '1', 'Requiere el fixture desechable unificado')
test.describe.configure({ mode: 'serial' })

const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const title = 'Configuración por secciones'
const field = (page: Page, name: string) => page.locator(`[id="${name}"]`)
const section = (page: Page, name: string) => page.getByRole('navigation', { name: 'Secciones de configuración' }).getByRole('button', { name, exact: true }).click()
const ready = async (page: Page) => {
  await waitForAdminShell(page)
  await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-ready', 'true')
}
async function login(page: Page, role: string) {
  expect((await page.request.post('/api/users/login', { data: { email: `${prefix}-${role}@example.test`, password } })).status()).toBe(200)
  await page.goto('/admin')
  // Initial active-site selection reloads the admin shell. Wait for that
  // bootstrap (also on a cold dev server) before using its selector.
  if (role !== 'outsider') await expect(page.locator('[data-testid="admin-site-context"]:visible').first()).toHaveAttribute('data-ready', 'true', { timeout: 30000 })
}
async function save(page: Page) {
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible({ timeout: 30000 })
  await ready(page)
}

test('ajustes: secciones reales, guardado completo, URL, historial, salida y aislamiento por sitio', async ({ page }) => {
  await login(page, 'admin')
  await openEditorial(page, 'illapa-pt', 'site-settings')
  // Entering settings never creates a commercial document automatically.
  const documents = page.getByLabel('Documento', { exact: true })
  const existing = documents.locator('option').filter({ hasText: new RegExp(`^${title}$`) })
  if (await existing.count()) await documents.selectOption({ label: title })
  await ready(page)
  await expect(page.getByRole('heading', { name: 'Identidad del sitio', exact: true })).toBeVisible()
  await expect(field(page, 'mainNavigation.0.label')).toHaveCount(0)
  await expect(field(page, 'contactEmail')).toHaveCount(0)
  await field(page, 'title').fill(title)
  await field(page, 'tagline').fill('Identidad conservada')
  await field(page, 'brandTone').selectOption('natural')
  await section(page, 'Menús y navegación')
  await expect(page).toHaveURL(/seccion=menus/)
  await expect(field(page, 'title')).toHaveCount(0)
  if (!await field(page, 'mainNavigation.0.label').count()) await page.getByRole('button', { name: 'Añadir Navegación principal', exact: true }).click()
  await field(page, 'mainNavigation.0.label').fill('Menú conservado')
  await field(page, 'mainNavigation.0.linkKind').selectOption('external')
  await field(page, 'mainNavigation.0.externalUrl').fill('https://example.com/menu/')
  await page.getByLabel('Buscar relaciones por título', { exact: true }).fill('Consulta de configuración')
  const choices = page.waitForResponse(response => {
    const url = new URL(response.url())
    return url.pathname === '/api/editorial/workspace' && url.searchParams.get('mode') === 'choices' &&
      url.searchParams.get('siteId') === 'illapa-pt' && url.searchParams.get('q') === 'Consulta de configuración'
  })
  await page.getByRole('button', { name: 'Buscar contenidos relacionados', exact: true }).click()
  expect((await choices).status()).toBe(200)
  await expect(page.getByText('Selecciones relacionadas actualizadas. El formulario conserva sus cambios.', { exact: true })).toBeVisible()
  await expect(field(page, 'mainNavigation.0.label')).toHaveValue('Menú conservado')
  await section(page, 'Encabezado y pie')
  await field(page, 'headerMode').selectOption('brand-and-tagline')
  if (!await field(page, 'footerColumns.0.heading').count()) await page.getByRole('button', { name: 'Añadir Columnas del pie', exact: true }).click()
  await field(page, 'footerColumns.0.heading').fill('Pie conservado')
  await section(page, 'Contacto y redes')
  await field(page, 'contactEmail').fill('settings@example.test')
  await field(page, 'contactWhatsapp').fill('+51900123456')
  if (!await field(page, 'socialLinks.0.network').count()) await page.getByRole('button', { name: 'Añadir Redes sociales', exact: true }).click()
  await field(page, 'socialLinks.0.network').selectOption('instagram')
  await field(page, 'socialLinks.0.externalUrl').fill('https://www.instagram.com/illapa-test/')
  await section(page, 'SEO')
  await field(page, 'seoTitle').fill('SEO conservado')
  await field(page, 'seoDescription').fill('Descripción conservada')
  await field(page, 'indexIntent').selectOption('noindex')
  // No hidden required title may prevent submitting from another section.
  await save(page)
  const id = await page.getByTestId('editorial-workspace').getAttribute('data-document-id')
  expect(id).toBeTruthy()
  await expect(page).toHaveURL(new RegExp(`seccion=seo.*id=${id}`))
  await page.reload()
  await ready(page)
  await expect(field(page, 'seoTitle')).toHaveValue('SEO conservado')
  await section(page, 'Identidad del sitio')
  await expect(field(page, 'title')).toHaveValue(title)
  await expect(field(page, 'tagline')).toHaveValue('Identidad conservada')
  await expect(field(page, 'brandTone')).toHaveValue('natural')
  await page.goBack()
  await expect(field(page, 'seoTitle')).toHaveValue('SEO conservado')
  await page.goForward()
  await expect(field(page, 'title')).toHaveValue(title)
  await section(page, 'Menús y navegación')
  await expect(field(page, 'mainNavigation.0.label')).toHaveValue('Menú conservado')
  await section(page, 'Encabezado y pie')
  await expect(field(page, 'footerColumns.0.heading')).toHaveValue('Pie conservado')
  await expect(field(page, 'headerMode')).toHaveValue('brand-and-tagline')
  await section(page, 'Contacto y redes')
  await expect(field(page, 'contactEmail')).toHaveValue('settings@example.test')
  await expect(field(page, 'socialLinks.0.network')).toHaveValue('instagram')
  await section(page, 'Publicación')
  await expect(page.getByRole('region', { name: 'Revisión y publicación' })).toBeVisible()
  await section(page, 'Historial y dependencias')
  await expect(page.getByRole('heading', { name: 'Historial y dependencias', exact: true })).toBeVisible()
  await section(page, 'Contacto y redes')
  await field(page, 'contactEmail').fill('pending@example.test')
  // Internal section switches keep the entire draft; leaving stays guarded.
  await section(page, 'SEO')
  const menu = page.getByRole('button', { name: 'Abrir Menú', exact: true })
  if (await menu.isVisible()) await menu.click()
  const pages = page.getByRole('navigation', { name: 'Módulos principales' }).getByRole('button', { name: 'Páginas', exact: true })
  if (await pages.getAttribute('aria-expanded') !== 'true') await pages.click()
  await page.getByRole('link', { name: 'Todas las páginas', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Cambios sin guardar' })).toBeVisible()
  await page.getByRole('button', { name: 'Continuar editando', exact: true }).click()
  await section(page, 'Contacto y redes')
  await expect(field(page, 'contactEmail')).toHaveValue('pending@example.test')
  page.once('dialog', dialog => dialog.dismiss())
  await page.locator('[data-testid="site-selector"]:visible').first().selectOption('illapa-es')
  await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-site-id', 'illapa-pt')
  await expect(field(page, 'contactEmail')).toHaveValue('pending@example.test')
  await save(page)
  await selectSite(page, 'illapa-es')
  await ready(page)
  await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-site-id', 'illapa-es')
  await expect(documents.locator(`option[value="${id}"]`)).toHaveCount(0)
  await expect(field(page, 'contactEmail')).not.toHaveValue('pending@example.test')
  await page.goto(`/admin/editorial?modulo=ajustes&seccion=contacto&id=${id}`)
  await ready(page)
  await expect(page.getByTestId('editorial-missing')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Guardar borrador', exact: true })).toBeDisabled()
})

test('ajustes: cada destino de configuración abre directamente su sección y documento guardado', async ({ page }) => {
  await login(page, 'admin')
  await openEditorial(page, 'illapa-pt', 'site-settings')
  await page.getByLabel('Documento', { exact: true }).selectOption({ label: title })
  await ready(page)
  const id = await page.getByTestId('editorial-workspace').getAttribute('data-document-id')
  for (const [key, name, input, value] of [
    ['menus', 'Menús y navegación', 'mainNavigation.0.label', 'Menú conservado'],
    ['encabezado-pie', 'Encabezado y pie', 'footerColumns.0.heading', 'Pie conservado'],
    ['contacto', 'Contacto y redes', 'contactEmail', 'pending@example.test'],
    ['identidad', 'Identidad del sitio', 'title', title],
    ['seo', 'SEO', 'seoTitle', 'SEO conservado'],
  ]) {
    await page.goto(`/admin/editorial?modulo=ajustes&seccion=${key}&id=${id}`)
    await ready(page)
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(field(page, input)).toHaveValue(value)
    await expect(page.getByRole('navigation', { name: 'Módulos principales' }).getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page')
  }
})

test('ajustes: lector sin settings.manage y usuario sin acceso no pueden escribir ni obtener datos de otro sitio', async ({ page }) => {
  await login(page, 'reviewer')
  await openEditorial(page, 'illapa-pt', 'site-settings')
  await page.getByLabel('Documento', { exact: true }).selectOption({ label: title })
  await ready(page)
  await expect(field(page, 'title')).toHaveValue(title)
  await expect(field(page, 'title')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Guardar borrador', exact: true })).toBeDisabled()
  await section(page, 'Contacto y redes')
  await expect(field(page, 'contactEmail')).toBeDisabled()
  const response = await page.request.post('/api/site-settings/editorial', { data: { action: 'create', siteId: 'illapa-pt', content: { title: 'No autorizado' } }, headers: { Origin: new URL(page.url()).origin } })
  expect(response.status()).toBe(403)
  await page.context().clearCookies()
  await login(page, 'ptonly')
  const forbidden = await page.request.get('/api/editorial/workspace?siteId=illapa-es&collection=site-settings')
  expect(forbidden.status()).toBe(403)
  expect(await forbidden.text()).not.toContain(title)
  await page.context().clearCookies()
  await login(page, 'outsider')
  await page.goto('/admin/editorial?modulo=ajustes&seccion=seo')
  await expect(page.getByRole('heading', { name: 'Seleccione el sitio activo', exact: true })).toBeVisible()
  await expect(field(page, 'seoTitle')).toHaveCount(0)
  expect((await page.request.get('/api/editorial/workspace?siteId=illapa-pt&collection=site-settings')).status()).toBe(403)
})
