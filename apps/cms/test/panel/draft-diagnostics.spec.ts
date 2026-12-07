import { test, expect, type Page } from '@playwright/test'
import { editorialSection as tab, openEditorial, openModule, openNewEditorial, selectEditorialDocument } from './editorial-context'

async function login(page: Page, role = 'editor') {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`ter10-${role}@example.test`)
  await page.locator('input[name="password"]').fill('ter10-disposable-editorial-password')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await openEditorial(page, 'ter10-en')
}

async function openDocument(page: Page, title: string) {
  await openModule(page, 'pages')
  await selectEditorialDocument(page, title)
  await expect(page.locator('[id="title"]')).toHaveValue(title)
}

const diagnostics = (page: Page) => page.getByRole('region', { name: 'Diagnóstico editorial', exact: true })

test('saved diagnostics are textual, accessible and inert, preserve semantic order and handle request failures', async ({ page }) => {
  await login(page)
  await openDocument(page, 'TER-43 draft diagnostics fixture')
  await tab(page, 'Publicación')
  const panel = diagnostics(page)
  const results = panel.getByTestId('draft-diagnostics-results')
  await expect(results).toBeVisible()
  await expect(panel).toContainText('Estado editorial: borrador')
  await expect(panel).toContainText('Colección pages')
  await expect(panel.locator('[data-diagnostic="media-withdrawn"]')).toHaveCount(4)
  await expect(panel.locator('[data-diagnostic="link-unpublished"]')).toHaveCount(3)
  await expect(panel.locator('[data-diagnostic] code')).toHaveText([
    'sections.items.image', 'sections.items.image', 'sections.target', 'sections.image',
    'sections.image', 'sections.items', 'sections.body.root.children.1.children.0',
  ])
  await expect(panel).not.toContainText('<script>window.__ter43=1</script>')
  await expect(panel.locator('script, img, canvas, iframe')).toHaveCount(0)
  await expect(panel.getByRole('button', { name: /Móvil|Escritorio/ })).toHaveCount(0)
  await expect(panel.getByTestId('page-preview-canvas')).toHaveCount(0)
  expect(await page.evaluate(() => Reflect.get(window, '__ter43'))).toBeUndefined()

  await page.route('**/api/editorial/draft-diagnostics?*', route => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'Denied' }] }) }))
  const refresh = panel.getByRole('button', { name: 'Actualizar diagnóstico', exact: true })
  await refresh.press('Enter')
  await expect(panel.getByRole('alert')).toContainText('Sin permiso')
  await expect(refresh).toBeFocused()
  await page.unroute('**/api/editorial/draft-diagnostics?*')
  await refresh.click()
  await expect(results).toBeVisible()
  await page.route('**/api/editorial/draft-diagnostics?*', route => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }))
  await refresh.click()
  await expect(panel.getByRole('alert')).toContainText('No se pudo cargar')
  await page.unroute('**/api/editorial/draft-diagnostics?*')
})

test('block creation focus and semantic reordering persist while diagnostics stay on the saved version', async ({ page }) => {
  await login(page)
  await openNewEditorial(page, 'pages')
  const suffix = Date.now().toString(36)
  const title = 'TER-43 panel diagnostics ' + suffix
  for (const [field, value] of Object.entries({
    title, summary: 'Disposable editorial diagnostics', body: 'Editor introduction', slug: `ter43-panel-${suffix}`,
    'seo.title': title, 'seo.description': 'Development only',
  })) { await tab(page, field.startsWith('seo.') ? 'SEO y relaciones' : 'Contenido'); await page.locator(`[id="${field}"]`).fill(value) }
  await page.locator('[id="seo.indexIntent"]').selectOption('noindex')
  await tab(page, 'Contenido')
  await page.locator('#page-profile').selectOption('library')
  await expect(diagnostics(page)).toHaveCount(0)

  await tab(page, 'Composición y componentes')
  const sections = page.getByRole('group', { name: 'Contenido', exact: true })
  await sections.getByRole('button', { name: 'Añadir Texto con encabezado (v1)', exact: true }).click()
  await expect(sections.getByRole('group', { name: '1 Texto con encabezado (v1)', exact: true })).toBeFocused()
  await page.locator('[id="sections.0.heading"]').fill('Saved prose <img src=x onerror="window.__ter43=1">')
  await page.locator('[id="sections.0.body"]').fill('Saved structural text <script>window.__ter43=1</script>')
  await sections.getByRole('button', { name: 'Añadir Contenido relacionado', exact: true }).click()
  await expect(sections.getByRole('group', { name: '2 Contenido relacionado', exact: true })).toBeFocused()
  await page.locator('[id="sections.1.heading"]').fill('Saved selection')
  await page.locator('[id="sections.1.items"]').selectOption({ label: 'Tours: Development fixture tours' })

  const savedResponse = page.waitForResponse(response => response.url().endsWith('/api/pages/editorial') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  const saved = await (await savedResponse).json()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible()
  await tab(page, 'Publicación')
  const panel = diagnostics(page)
  await expect(panel.getByTestId('draft-diagnostics-results')).toBeVisible()
  await expect(panel).toContainText('No se detectaron problemas')
  await expect(panel).toContainText('Estado editorial: borrador')
  await expect(panel).toContainText(`Documento ${saved.id} · Versión ${saved.version}`)
  await expect(panel).not.toContainText('Saved prose')
  await expect(panel.locator('script, img, canvas, iframe')).toHaveCount(0)
  expect(await page.evaluate(() => Reflect.get(window, '__ter43'))).toBeUndefined()

  await tab(page, 'Composición y componentes')
  await page.locator('[id="sections.0.heading"]').fill('Heading saved after reorder')
  await tab(page, 'Publicación')
  await expect(panel).toContainText('Hay cambios sin guardar')
  await expect(panel).not.toContainText('Heading saved after reorder')
  await tab(page, 'Composición y componentes')
  await sections.getByRole('button', { name: 'Subir 2 Contenido relacionado', exact: true }).click()
  await expect(sections.getByRole('button', { name: 'Bajar 1 Contenido relacionado', exact: true })).toBeFocused()
  await tab(page, 'Publicación')
  await expect(panel).toContainText('No se detectaron problemas')
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(panel.getByTestId('draft-diagnostics-results')).toBeVisible()
  await expect(panel).not.toContainText('Heading saved after reorder')
  await expect(panel).toContainText('No se detectaron problemas')

  await page.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
  await expect(panel.getByTestId('draft-diagnostics-results')).toBeVisible()
  await expect(page.locator('[id="sections.0.heading"]')).toHaveValue('Saved selection')
  await expect(page.locator('[id="sections.1.heading"]')).toHaveValue('Heading saved after reorder')
  const draft = await (await page.request.get(`/api/pages/${saved.id}?draft=true&depth=0`)).json()
  expect(draft.sections.map((row: { blockType: string }) => row.blockType)).toEqual(['selection', 'prose'])
})
