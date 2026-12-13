import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { editorialSection as tab, openModule, openNewEditorial, selectEditorialDocument, selectSite } from './editorial-context'

/** ADR-007 vertical slice through the real browser, CMS, PostgreSQL (runtime
 * role), public API v2 and the Next.js QA route. Requires unified-e2e-setup.ts
 * on a dedicated database; enabled with UNIFIED_E2E=1. */
test.skip(process.env.UNIFIED_E2E !== '1', 'Requires the unified pages E2E stack (UNIFIED_E2E=1)')
test.describe.configure({ mode: 'serial' })
const contexts: BrowserContext[] = []
test.afterEach(async ({}, info) => {
  const owned = contexts.splice(0)
  try {
    if (info.status !== info.expectedStatus) for (const [index, context] of owned.entries()) {
      for (const [pageIndex, page] of context.pages().entries()) {
        const path = info.outputPath(`unified-context-${index}-${pageIndex}.png`)
        await page.screenshot({ path, fullPage: true }).then(() => info.attach(`unified-context-${index}-${pageIndex}`, { path, contentType: 'image/png' })).catch(() => {})
      }
    }
  } finally { await Promise.allSettled(owned.map(context => context.close())) }
})

const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const webBase = process.env.WEB_QA_URL ?? 'http://127.0.0.1:3300'
const markets = [
  { siteId: 'illapa-pt', market: 'pt', root: 'Destinos', rootSlug: 'destinos', child: 'Gastronomia', childSlug: 'gastronomia', page: 'Ceviche andino', slug: 'ceviche-andino', faq: 'O que provar?' },
  { siteId: 'illapa-es', market: 'es', root: 'Destinos', rootSlug: 'destinos', child: 'Gastronomía', childSlug: 'gastronomia', page: 'Machu Picchu', slug: 'machu-picchu', faq: '¿Qué llevar?' },
  { siteId: 'illapa-en', market: 'en', root: 'Experiences', rootSlug: 'experiences', child: 'Food', childSlug: 'food', page: 'Andean cooking class', slug: 'andean-cooking-class', faq: 'What to bring?' },
] as const

async function login(browser: Browser, role: string, owned = contexts): Promise<Page> {
  const context = await browser.newContext()
  owned.push(context)
  const page = await context.newPage()
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`${prefix}-${role}@example.test`)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  // Members land in one site: the selector auto-selects the first accessible site and reloads.
  if (['editor', 'reviewer', 'publisher', 'ptonly'].includes(role)) await expect(page.getByTestId('site-selector')).toHaveValue(/^illapa-/, { timeout: 30000 })
  return page
}
async function save(page: Page) {
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible({ timeout: 30000 })
}
async function transition(page: Page, action: string, state: string) {
  await tab(page, 'Publicación')
  await page.getByRole('button', { name: action, exact: true }).click()
  await expect(page.getByText(new RegExp(`Operación completada: ${state}`))).toBeVisible({ timeout: 30000 })
  await tab(page, 'Contenido')
}
async function openDocument(page: Page, collection: string, title: string) {
  await openModule(page, collection)
  await selectEditorialDocument(page, title)
  await expect(page.locator('[id="title"]')).toHaveValue(title)
}
async function govern(editor: Page, reviewer: Page, publisher: Page, collection: string, title: string) {
  await transition(editor, 'Enviar a revisión', 'in-review')
  await openDocument(reviewer, collection, title)
  // Separation of duties is visible: the editor has no approval action.
  await transition(reviewer, 'Aprobar versión', 'approved')
  await openDocument(publisher, collection, title)
  await transition(publisher, 'Publicar versión aprobada', 'published')
}

test('navigation shows only the permitted primary modules', async ({ browser }) => {
  const admin = await login(browser, 'admin')
  const nav = admin.getByRole('navigation', { name: 'Módulos principales' })
  // TER-43: modules are expandable groups (buttons); submodules are links.
  await expect(nav.getByRole('button')).toHaveText(['Usuarios', 'Categorías', 'Páginas', 'Plantillas', 'Componentes', 'Configuración'])
  const editor = await login(browser, 'editor')
  await expect(editor.getByRole('navigation', { name: 'Módulos principales' }).getByRole('button')).toHaveText(['Categorías', 'Páginas', 'Componentes', 'Configuración'])
  await expect(editor.getByTestId('site-selector').locator('option')).toHaveText(['Illapa English', 'Illapa Español', 'Illapa Português'])
  const outsider = await login(browser, 'outsider')
  await expect(outsider.getByRole('navigation', { name: 'Módulos principales' })).toHaveCount(0)
  await expect(outsider.getByTestId('site-selector')).toHaveCount(0)
  await editor.screenshot({ path: test.info().outputPath('editor-home.png'), fullPage: true })
})

for (const market of markets) {
  test.describe(market.siteId, () => {
    const owned: BrowserContext[] = []
    let editor: Page, reviewer: Page, publisher: Page
    const route = `/${market.rootSlug}/${market.childSlug}/${market.slug}/`
    test.beforeAll(async ({ browser }) => {
      ;[editor, reviewer, publisher] = await Promise.all(['editor', 'reviewer', 'publisher'].map(role => login(browser, role, owned)))
      for (const page of [editor, reviewer, publisher]) await selectSite(page, market.siteId)
    })
    test.afterEach(async ({}, info) => {
      if (info.status !== info.expectedStatus) for (const [index, context] of owned.entries()) {
        for (const [at, page] of context.pages().entries()) {
          const path = info.outputPath(`market-context-${index}-${at}.png`)
          await page.screenshot({ path, fullPage: true }).then(() => info.attach(`market-context-${index}-${at}`, { path, contentType: 'image/png' })).catch(() => {})
        }
      }
    })
    test.afterAll(async () => { await Promise.allSettled(owned.splice(0).map(context => context.close())) })

    // Separate workflow checkpoints keep the existing per-test budget. The
    // same three real user sessions continue through the complete serial flow.
    test('root category is authored, independently reviewed and published', async () => {
    await openNewEditorial(editor, 'categories')
    await editor.locator('[id="title"]').fill(market.root)
    await editor.locator('[id="slug"]').fill(market.rootSlug)
    await save(editor)
    await govern(editor, reviewer, publisher, 'categories', market.root)
    })
    test('subcategory is authored, independently reviewed and published', async () => {
    await openNewEditorial(editor, 'categories')
    await editor.locator('[id="title"]').fill(market.child)
    await editor.locator('[id="slug"]').fill(market.childSlug)
    await editor.getByLabel('Categoría padre', { exact: true }).selectOption({ label: market.root })
    await save(editor)
    await govern(editor, reviewer, publisher, 'categories', market.child)
    })

    test('page components, derived route and saved data survive reload', async () => {
    await openNewEditorial(editor, 'pages')
    await editor.locator('[id="title"]').fill(market.page)
    await editor.locator('[id="summary"]').fill(`Resumen ${market.market}`)
    await editor.locator('[id="body"]').fill(`Introducción ${market.market}`)
    await editor.locator('[id="slug"]').fill(market.slug)
    await editor.locator('[id="primaryCategory"]').selectOption({ label: `Categorías: ${market.child}` })
    await tab(editor, 'Composición y componentes')
    await editor.getByRole('button', { name: 'Añadir Encabezado', exact: true }).click()
    await editor.locator('[id="sections.0.text"]').fill(`Cómo llegar ${market.market}`)
    await editor.getByRole('button', { name: 'Añadir Preguntas frecuentes', exact: true }).click()
    await editor.getByRole('button', { name: 'Añadir Preguntas', exact: true }).click()
    await editor.locator('[id="sections.1.items.0.question"]').fill(market.faq)
    await editor.locator('[id="sections.1.items.0.answer"]').fill(`Respuesta ${market.market}`)
    await editor.getByRole('button', { name: 'Añadir Vídeo', exact: true }).click()
    await editor.locator('[id="sections.2.url"]').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    await editor.locator('[id="sections.2.title"]').fill(`Vídeo ${market.market}`)
    await editor.getByRole('button', { name: 'Añadir Itinerario', exact: true }).click()
    await editor.getByRole('button', { name: 'Añadir Etapas', exact: true }).click()
    await editor.locator('[id="sections.3.stages.0.day"]').fill('1')
    await editor.locator('[id="sections.3.stages.0.title"]').fill('Llegada')
    await editor.locator('[id="sections.3.stages.0.description"]').fill('Traslado al hotel')
    // Reorder: the FAQ moves before the heading.
    await editor.getByRole('button', { name: 'Subir 2 Preguntas frecuentes', exact: true }).click()
    await tab(editor, 'SEO y relaciones')
    await editor.locator('[id="seo.title"]').fill(`${market.page} | QA`)
    await editor.locator('[id="seo.description"]').fill(`Descripción ${market.market}`)
    await editor.locator('[id="seo.indexIntent"]').selectOption('noindex')
    await tab(editor, 'Contenido')
    await expect(editor.locator('.status-pill--dirty')).toHaveText('Cambios sin guardar')
    await save(editor)
    await expect(editor.getByTestId('derived-route')).toContainText(route)

    // 3. Persistence across a real reload.
    await editor.reload()
    await openDocument(editor, 'pages', market.page)
    await tab(editor, 'Composición y componentes')
    await expect(editor.locator('[id="sections.0.items.0.question"]')).toHaveValue(market.faq)
    await expect(editor.locator('[id="sections.1.text"]')).toHaveValue(`Cómo llegar ${market.market}`)
    await editor.screenshot({ path: test.info().outputPath(`${market.siteId}-editor.png`), fullPage: true })
    })

    test('independent publication reaches API v2 and Next.js only on its own site', async () => {
    await govern(editor, reviewer, publisher, 'pages', market.page)

    // 5. Public API v2 and isolation.
    const response = await editor.request.get(`/public/v2/page?siteId=${market.siteId}&pathname=${encodeURIComponent(route)}`)
    expect(response.status()).toBe(200)
    const dto = await response.json()
    expect(dto.title).toBe(market.page)
    expect(dto.components.map((component: { type: string }) => component.type)).toEqual(['rich-text', 'faq', 'heading', 'video', 'itinerary'])
    for (const other of markets.filter(entry => entry.siteId !== market.siteId)) {
      expect((await editor.request.get(`/public/v2/page?siteId=${other.siteId}&pathname=${encodeURIComponent(route)}`)).status()).toBe(404)
    }

    // 6. Minimal Next.js rendering on the QA route of the market.
    const web = await editor.context().newPage()
    await web.goto(`${webBase}/qa/${market.market}${route}`)
    await expect(web.getByRole('heading', { level: 1, name: market.page })).toBeVisible()
    await expect(web.getByText(market.faq)).toBeVisible()
    await expect(web.locator('iframe[src*="youtube-nocookie.com/embed/dQw4w9WgXcQ"]')).toBeVisible()
    await expect(web.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
    await web.screenshot({ path: test.info().outputPath(`${market.siteId}-web.png`), fullPage: true })
    await expect((await web.request.get(`${webBase}/qa/${market.market}/no-existe/`)).status()).toBe(404)
    await web.close()
    })

    // HU-02 + HU-06: editing the published page creates a draft and the web keeps serving the published
    // version; once the new version is published, reloading the public page shows it.
    test('an edited published page stays published on the web until its new version is published', async () => {
    const before = `Cómo llegar ${market.market}`
    const after = `Cómo llegar ${market.market} (v2)`
    await openDocument(editor, 'pages', market.page)
    await tab(editor, 'Composición y componentes')
    await editor.locator('[id="sections.1.text"]').fill(after)
    await tab(editor, 'Contenido')
    await save(editor)

    const web = await editor.context().newPage()
    await web.goto(`${webBase}/qa/${market.market}${route}`)
    await expect(web.getByText(before, { exact: true })).toBeVisible()
    await expect(web.getByText(after, { exact: true })).toHaveCount(0)

    await govern(editor, reviewer, publisher, 'pages', market.page)
    await web.reload()
    await expect(web.getByText(after, { exact: true })).toBeVisible()
    await expect(web.getByText(before, { exact: true })).toHaveCount(0)
    await web.screenshot({ path: test.info().outputPath(`${market.siteId}-web-republished.png`), fullPage: true })
    await web.close()
    })
  })
}

test('site context isolates lists and cannot be widened by a forged cookie', async ({ browser }) => {
  const editor = await login(browser, 'editor')
  await selectSite(editor, 'illapa-pt')
  await openModule(editor, 'pages')
  const pageTitles = editor.getByRole('table', { name: 'Páginas del sitio' }).locator('tbody td:first-child a')
  await expect(pageTitles.filter({ hasText: 'Ceviche andino' })).toHaveCount(1)
  const titles = await pageTitles.allTextContents()
  expect(titles).toContain('Ceviche andino')
  expect(titles).not.toContain('Machu Picchu')
  expect(titles).not.toContain('Andean cooking class')
  // REST honours the same scope; a forged preference narrows to nothing, never widens.
  const own = await editor.request.get('/api/pages?depth=0&limit=100&draft=true')
  const ownTitles = (await own.json()).docs.map((doc: { title: string }) => doc.title)
  expect(ownTitles).toContain('Ceviche andino')
  expect(ownTitles).not.toContain('Machu Picchu')
  expect(ownTitles).not.toContain('Andean cooking class')
  // A single-site editor forging another site's preference gets nothing, and cannot select it.
  const ptOnly = await login(browser, 'ptonly')
  await expect(ptOnly.getByTestId('site-selector').locator('option')).toHaveText(['Illapa Português'])
  await ptOnly.context().addCookies([{ name: 'illapa-active-site', value: 'illapa-es', url: process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3301' }])
  expect((await (await ptOnly.request.get('/api/pages?depth=0&limit=100&draft=true')).json()).docs).toEqual([])
  expect((await ptOnly.request.post('/api/editorial/active-site', { data: { siteId: 'illapa-es' }, headers: { Origin: new URL(process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3301').origin } })).status()).toBe(403)
  const outsider = await login(browser, 'outsider')
  await outsider.context().addCookies([{ name: 'illapa-active-site', value: 'illapa-es', url: process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3301' }])
  expect((await (await outsider.request.get('/api/pages?depth=0&limit=100&draft=true')).json()).docs).toEqual([])
  expect((await outsider.request.post('/api/editorial/active-site', { data: { siteId: 'illapa-es' }, headers: { Origin: new URL(process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3301').origin } })).status()).toBe(403)
  // An edit in progress blocks switching sites (unsaved changes guard).
  await openNewEditorial(editor, 'pages')
  await editor.locator('[id="title"]').fill('Borrador sin guardar')
  editor.once('dialog', dialog => void dialog.dismiss())
  await editor.getByTestId('site-selector').selectOption('illapa-es')
  await expect(editor.getByTestId('site-selector')).toHaveValue('illapa-pt')
  await expect(editor.locator('[id="title"]')).toHaveValue('Borrador sin guardar')
})
