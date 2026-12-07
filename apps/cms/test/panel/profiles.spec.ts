import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { editorialSection as tab, openNewEditorial, selectSite } from './editorial-context'

/** TER-37/42 · The Pages module is not generic: a redactor creates and edits a
 * tour with its specialised data (profileData) from Páginas, sees the server
 * validation and corrects it. Requires test/unified-e2e-setup.ts on a dedicated
 * disposable database and the CMS running as illapa_app; enabled with PROFILES_E2E=1. */
test.skip(process.env.PROFILES_E2E !== '1', 'Requires the profiles E2E stack (PROFILES_E2E=1)')
test.describe.configure({ mode: 'serial' })
const contexts: BrowserContext[] = []
test.afterEach(async ({}, info) => {
  const owned = contexts.splice(0)
  try {
    if (info.status !== info.expectedStatus) for (const [index, context] of owned.entries()) {
      for (const [pageIndex, page] of context.pages().entries()) {
        const path = info.outputPath(`profile-context-${index}-${pageIndex}.png`)
        await page.screenshot({ path, fullPage: true }).then(() => info.attach(`profile-context-${index}-${pageIndex}`, { path, contentType: 'image/png' })).catch(() => {})
      }
    }
  } finally { await Promise.allSettled(owned.map(context => context.close())) }
})

const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const title = 'Camino Inca en cuatro días'

async function openPages(page: Page) {
  await openNewEditorial(page, 'pages')
  await expect(page.locator('#page-profile')).toBeEnabled()
}

async function login(browser: Browser, role: string): Promise<Page> {
  const context = await browser.newContext()
  contexts.push(context)
  const page = await context.newPage()
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`${prefix}-${role}@example.test`)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await expect(page.getByTestId('site-selector')).toHaveValue(/^illapa-/, { timeout: 30000 })
  return page
}
async function save(page: Page) {
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible({ timeout: 30000 })
}

test('a tour is created, validated and edited from Páginas with its specialised data', async ({ browser }) => {
  const editor = await login(browser, 'editor')
  await selectSite(editor, 'illapa-es')
  await openPages(editor)
  const profile = editor.getByTestId('profile-section')
  await expect(profile).toContainText('La categoría solo clasifica la página y fija el inicio de su ruta')
  await editor.locator('#page-profile').selectOption({ label: 'Tour' })
  const data = editor.getByTestId('profile-data')
  await editor.locator('[id="title"]').fill(title)
  await editor.locator('[id="summary"]').fill('Ruta clásica hacia Machu Picchu')
  await editor.locator('[id="body"]').fill('Cuatro días por el camino inca.')
  await editor.locator('[id="slug"]').fill('camino-inca-4d')
  await tab(editor, 'Datos especializados')
  await expect(editor.getByRole('group', { name: 'Datos de Tour' })).toBeVisible()
  await editor.locator('[id="profileData.durationDays"]').fill('4')
  await tab(editor, 'SEO y relaciones')
  await editor.locator('[id="seo.title"]').fill(title)
  await editor.locator('[id="seo.description"]').fill('Tour sintético de prueba')
  await editor.locator('[id="seo.indexIntent"]').selectOption('noindex')
  await tab(editor, 'Datos especializados')
  // A draft may be incomplete.
  await save(editor)

  // Submission requires the complete profile data: the server explains what is missing.
  await tab(editor, 'Publicación')
  await editor.getByRole('button', { name: 'Enviar a revisión', exact: true }).click()
  await expect(editor.locator('.editorial-message--error')).toContainText('profileData.productIdentity es obligatorio')
  await tab(editor, 'Datos especializados')

  // Out-of-range values are flagged by the form (limits from the same profile
  // descriptors the server enforces; the server-side refusal is covered by
  // test/profiles.integration.ts) and nothing is saved.
  await editor.locator('[id="profileData.productIdentity"]').fill('INCA-4D')
  const duration = editor.locator('[id="profileData.durationDays"]')
  await duration.fill('0')
  await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  expect(await duration.evaluate(element => (element as HTMLInputElement).validity.rangeUnderflow)).toBe(true)
  await expect(editor.locator('.status-pill--dirty')).toHaveText('Cambios sin guardar')
  await expect(editor.locator('[id="profileData.productIdentity"]')).toHaveValue('INCA-4D')

  // The specialised data is complete: itinerary, inclusions and difficulty.
  await editor.locator('[id="profileData.durationDays"]').fill('4')
  await data.getByRole('button', { name: 'Añadir Itinerario', exact: true }).click()
  await editor.locator('[id="profileData.itinerary.0.stage"]').fill('1')
  await editor.locator('[id="profileData.itinerary.0.title"]').fill('Cusco – Km 82')
  await editor.locator('[id="profileData.itinerary.0.description"]').fill('Inicio de la caminata')
  await data.getByRole('button', { name: 'Añadir Inclusiones', exact: true }).click()
  await editor.locator('[id="profileData.inclusions.0.item"]').fill('Guía oficial')
  await editor.locator('[id="profileData.difficulty"]').selectOption('challenging')
  await save(editor)
  await tab(editor, 'Contenido')
  await expect(editor.getByTestId('derived-route')).toContainText('/camino-inca-4d/')

  // Persistence across a real reload, then submission succeeds.
  const recordURL = editor.url()
  await editor.reload()
  await expect(editor).toHaveURL(recordURL)
  await expect(editor.getByTestId('editorial-workspace')).toHaveAttribute('data-ready', 'true')
  await expect(editor.locator('#page-profile')).toHaveValue('tour')
  await tab(editor, 'Datos especializados')
  await expect(editor.locator('[id="profileData.productIdentity"]')).toHaveValue('INCA-4D')
  await expect(editor.locator('[id="profileData.itinerary.0.title"]')).toHaveValue('Cusco – Km 82')
  await expect(editor.locator('[id="profileData.difficulty"]')).toHaveValue('challenging')
  await editor.locator('[id="profileData.durationDays"]').fill('5')
  await save(editor)
  await tab(editor, 'Publicación')
  await editor.getByRole('button', { name: 'Enviar a revisión', exact: true }).click()
  await expect(editor.getByText(/Operación completada: in-review/)).toBeVisible({ timeout: 30000 })
})

test('changing the profile empties the specialised data and a generic page has none', async ({ browser }) => {
  const editor = await login(browser, 'editor')
  await selectSite(editor, 'illapa-es')
  await openPages(editor)
  await editor.locator('#page-profile').selectOption({ label: 'Artículo' })
  await tab(editor, 'Datos especializados')
  await expect(editor.locator('[id="profileData.authorName"]')).toBeVisible()
  await editor.locator('[id="profileData.authorName"]').fill('Redacción')
  await tab(editor, 'Contenido')
  await editor.locator('#page-profile').selectOption({ label: 'Página genérica' })
  await editor.getByRole('alertdialog', { name: 'Cambiar el perfil de datos' }).getByRole('button', { name: 'Cambiar y vaciar los datos' }).click()
  await expect(editor.getByTestId('profile-data')).toHaveCount(0)
  await editor.locator('#page-profile').selectOption({ label: 'Artículo' })
  await tab(editor, 'Datos especializados')
  await expect(editor.locator('[id="profileData.authorName"]')).toHaveValue('')
})
