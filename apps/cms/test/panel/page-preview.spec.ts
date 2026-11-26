import { test, expect, type Page } from '@playwright/test'

async function login(page: Page, role = 'editor') {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`ter10-${role}@example.test`)
  await page.locator('input[name="password"]').fill('ter10-disposable-editorial-password')
  await page.getByRole('button', { name: 'Login', exact: true }).click()
  await page.waitForURL('**/admin')
  const openMenu = page.getByRole('button', { name: 'Open Menu', exact: true })
  if (await openMenu.isVisible()) await openMenu.click()
  await page.getByRole('link', { name: 'Espacio editorial' }).click()
  await expect(page.getByRole('heading', { name: 'Espacio editorial', exact: true })).toBeVisible()
  const closeMenu = page.getByRole('button', { name: 'Close Menu', exact: true })
  if (await closeMenu.isVisible()) await closeMenu.click()
  await page.getByLabel('Sitio', { exact: true }).selectOption('ter10-en')
  await expect(page.locator('[id="pathname"]')).toBeVisible()
}

async function openDocument(page: Page, title: string) {
  await page.getByLabel('Tipo de contenido', { exact: true }).selectOption('pages')
  await page.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
  await page.getByLabel('Documento', { exact: true }).selectOption({ label: title })
  await page.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
  await expect(page.locator('[id="title"]')).toHaveValue(title)
}

const preview = (page: Page) => page.getByRole('region', { name: 'Vista previa estructural', exact: true })
const blockTypes = (page: Page) => preview(page).locator('[data-block-type]').evaluateAll(elements => elements.map(element => element.getAttribute('data-block-type')))

test('saved six-block preview is structural, responsive, inert and diagnoses withdrawn media and request failures', async ({ page }) => {
  await login(page)
  await openDocument(page, 'TER-43 structural preview fixture')
  const panel = preview(page)
  await expect(panel.getByTestId('page-preview-canvas')).toBeVisible()
  await expect(panel).toContainText('Estado editorial: borrador')
  expect(await blockTypes(page)).toEqual(['gallery', 'cta', 'hero', 'governed-image', 'selection', 'prose'])
  await expect(panel.locator('[data-diagnostic="media-withdrawn"]')).toHaveCount(4)
  await expect(panel).toContainText('<script>window.__ter43=1</script>')
  await expect(panel.locator('script, img[src="x"]')).toHaveCount(0)
  expect(await page.evaluate(() => Reflect.get(window, '__ter43'))).toBeUndefined()

  const canvas = panel.getByTestId('page-preview-canvas')
  await panel.getByRole('button', { name: 'Móvil (390 px)', exact: true }).click()
  await expect(canvas).toHaveCSS('width', '390px')
  await expect(panel.getByRole('button', { name: 'Móvil (390 px)', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await panel.getByRole('button', { name: 'Escritorio (960 px)', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Escritorio (960 px)', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const desktopWidth = await canvas.evaluate(element => element.getBoundingClientRect().width)
  expect(desktopWidth).toBeGreaterThan(390)
  expect(desktopWidth).toBeLessThanOrEqual(960)

  await page.route('**/api/editorial/page-preview?*', route => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'Denied' }] }) }))
  const refresh = panel.getByRole('button', { name: 'Actualizar vista previa', exact: true })
  await refresh.press('Enter')
  await expect(panel.getByRole('alert')).toContainText('Sin permiso')
  await expect(refresh).toBeFocused()
  await page.unroute('**/api/editorial/page-preview?*')
  await panel.getByRole('button', { name: 'Actualizar vista previa', exact: true }).click()
  await expect(canvas).toBeVisible()
  await page.route('**/api/editorial/page-preview?*', route => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }))
  await panel.getByRole('button', { name: 'Actualizar vista previa', exact: true }).click()
  await expect(panel.getByRole('alert')).toContainText('No se pudo cargar')
  await page.unroute('**/api/editorial/page-preview?*')
})

test('block creation focus and reordering persist through save and reload while preview stays on the saved version', async ({ page }) => {
  await login(page)
  const suffix = Date.now().toString(36)
  const title = 'TER-43 panel reorder ' + suffix
  for (const [field, value] of Object.entries({
    title, summary: 'Disposable structural preview', body: 'Editor introduction', pathname: `/ter43-panel-${suffix}/`,
    'seo.title': title, 'seo.description': 'Development only',
  })) await page.locator(`[id="${field}"]`).fill(value)
  await page.locator('[id="seo.indexIntent"]').selectOption('noindex')
  await page.locator('[id="pageKind"]').selectOption('library')
  await expect(preview(page)).toHaveCount(0)

  const sections = page.getByRole('group', { name: 'Bloques aprobados', exact: true })
  await sections.getByRole('button', { name: 'Añadir Texto', exact: true }).click()
  await expect(sections.getByRole('group', { name: '1 Texto', exact: true })).toBeFocused()
  await page.locator('[id="sections.0.heading"]').fill('Saved prose <img src=x onerror="window.__ter43=1">')
  await page.locator('[id="sections.0.body"]').fill('Saved structural text <script>window.__ter43=1</script>')
  await sections.getByRole('button', { name: 'Añadir Selección editorial', exact: true }).click()
  await expect(sections.getByRole('group', { name: '2 Selección editorial', exact: true })).toBeFocused()
  await page.locator('[id="sections.1.heading"]').fill('Saved selection')
  await page.locator('[id="sections.1.items"]').selectOption({ label: 'Tours: Development fixture tours' })

  const savedResponse = page.waitForResponse(response => response.url().endsWith('/api/pages/editorial') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  const saved = await (await savedResponse).json()
  await expect(preview(page).getByTestId('page-preview-canvas')).toBeVisible()
  expect(await blockTypes(page)).toEqual(['prose', 'selection'])
  await expect(preview(page)).toContainText('Estado editorial: borrador')
  await expect(preview(page)).toContainText(`Documento ${saved.id} · Versión ${saved.version}`)
  await expect(preview(page).locator('script, img[src="x"]')).toHaveCount(0)
  expect(await page.evaluate(() => Reflect.get(window, '__ter43'))).toBeUndefined()

  await page.locator('[id="sections.0.heading"]').fill('Heading saved after reorder')
  await expect(preview(page)).toContainText('Hay cambios sin guardar')
  await expect(preview(page)).not.toContainText('Heading saved after reorder')
  await sections.getByRole('button', { name: 'Subir 2 Selección editorial', exact: true }).click()
  await expect(sections.getByRole('button', { name: 'Bajar 1 Selección editorial', exact: true })).toBeFocused()
  // Dirty form changes never reorder the saved preview.
  expect(await blockTypes(page)).toEqual(['prose', 'selection'])
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(preview(page).getByTestId('page-preview-canvas')).toBeVisible()
  await expect(preview(page)).toContainText('Heading saved after reorder')
  expect(await blockTypes(page)).toEqual(['selection', 'prose'])

  await page.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
  await expect(preview(page).getByTestId('page-preview-canvas')).toBeVisible()
  expect(await blockTypes(page)).toEqual(['selection', 'prose'])
  await expect(page.locator('[id="sections.0.heading"]')).toHaveValue('Saved selection')
  await expect(page.locator('[id="sections.1.heading"]')).toHaveValue('Heading saved after reorder')
  const draft = await (await page.request.get(`/api/pages/${saved.id}?draft=true&depth=0`)).json()
  expect(draft.sections.map((row: { blockType: string }) => row.blockType)).toEqual(['selection', 'prose'])
})
