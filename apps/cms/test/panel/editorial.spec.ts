import { test, expect, type Page } from '@playwright/test'
import { openEditorial, openModule, selectSite } from './editorial-context'


async function section(page: Page, name: 'Contenido' | 'SEO y relaciones' | 'Publicación') {
  await page.getByRole('button', { name, exact: true }).click()
}
async function fieldSection(page: Page, field: string) {
  await section(page, field.startsWith('seo.') || field.startsWith('routeChange.') || ['tours', 'destinations', 'experiences', 'articles', 'pages', 'editorial-choices'].includes(field) ? 'SEO y relaciones' : 'Contenido')
}
/** Transitions live in the Publicación section, hidden (display:none) while another section is
 * open, and its actions block only renders for a saved, clean, loaded version. An absence check
 * must open the section, wait for that block and the expected state, or it passes vacuously. */
async function expectNoPublicationAction(page: Page, name: string, state: string) {
  await section(page, 'Publicación')
  const publication = page.locator('.editorial-workspace .editorial-publication')
  await expect(publication).toBeVisible()
  await expect(publication.locator('.publication-state strong')).toHaveText(state)
  await expect(publication.locator('[aria-label="Acciones editoriales"]')).toBeAttached()
  await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0)
  await section(page, 'Contenido')
}
async function editorialAction(page: Page, name: string) {
  await section(page, 'Publicación')
  await page.getByRole('button', { name, exact: true }).click()
  await section(page, 'Contenido')
}

// Runs only after content.integration.ts on its dedicated disposable database.
// All authoring/decisions below use visible UI, never privileged write APIs.
async function login(page: Page, role: string, collection = 'pages') {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`ter10-${role}@example.test`)
  await page.locator('input[name="password"]').fill('ter10-disposable-editorial-password')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await openEditorial(page, 'ter10-en', collection)
}
async function openDocument(page: Page, type: string, title: string) {
  await openModule(page, type)
  await section(page, 'Contenido')
  await page.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
  await page.getByLabel('Documento', { exact: true }).selectOption({ label: title })
  await page.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
  await expect(page.locator('[id="title"]')).toHaveValue(title)
}
async function reviewAndPublish(reviewer: Page, publisher: Page, type: string, title: string) {
  await openDocument(reviewer, type, title)
  await expect(reviewer.locator(type === 'pages' ? '#slug' : '#pathname')).toBeDisabled()
  await editorialAction(reviewer, 'Aprobar versión')
  await expect(reviewer.getByText(/Operación completada: approved/)).toBeVisible()
  await openDocument(publisher, type, title)
  await editorialAction(publisher, 'Publicar versión aprobada')
  await expect(publisher.getByText(/Operación completada: published/)).toBeVisible()
}

test('editor, independent reviewer and publisher create, relate and move a derived URL through the real panel', async ({ browser }, testInfo) => {
  const suffix = Date.now().toString(36)
  const title = 'Panel Salkantay fixture ' + suffix
  const pathname = `/panel-salkantay-${suffix}/`, renamed = `/panel-salkantay-renamed-${suffix}/`
  const slug = pathname.slice(1, -1), renamedSlug = renamed.slice(1, -1)
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  const [editor, reviewer, publisher] = await Promise.all(contexts.map(context => context.newPage()))
  try {
    await login(editor, 'editor'); await login(reviewer, 'reviewer'); await login(publisher, 'publisher')
    await editor.locator('[id="title"]').fill(title)
    await editor.locator('[id="summary"]').fill('Development only, no approved commercial offer')
    await editor.locator('[id="body"]').fill('Original introduction for the test hub')
    await expect(editor.locator('#pathname')).toHaveCount(0)
    await expect(editor.getByTestId('derived-route')).toContainText('se generará al guardar')
    await editor.locator('#slug').fill(slug)
    await section(editor, 'SEO y relaciones')
    await editor.locator('[id="seo.title"]').fill('Panel development fixture')
    await editor.locator('[id="seo.description"]').fill('Development content, not approved for sale')
    await editor.locator('[id="seo.indexIntent"]').selectOption('noindex')
    await section(editor, 'Contenido')
    await editor.locator('#page-profile').selectOption('commercial-hub')
    await section(editor, 'SEO y relaciones')
    await editor.locator('[id="tours"]').selectOption({ label: 'Tours: Development fixture tours' })
    await section(editor, 'SEO y relaciones')
    await editor.locator('[id="destinations"]').selectOption({ label: 'Destinos: Cusco development fixture' })
    await editor.locator('[id="experiences"]').selectOption({ label: 'Experiencias: Trekking development fixture' })
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.getByText(/Operación completada: draft/)).toBeVisible()
    await section(editor, 'Contenido')
    await expect(editor.getByTestId('derived-route')).toContainText(pathname)
    await editorialAction(editor, 'Enviar a revisión')
    await expect(editor.getByText(/Operación completada: in-review/)).toBeVisible()
    await expectNoPublicationAction(editor, 'Aprobar versión', 'En revisión')
    await reviewAndPublish(reviewer, publisher, 'pages', title)
    await publisher.screenshot({ path: testInfo.outputPath('published-panel.png'), fullPage: true })
    await testInfo.attach('Published editorial panel', { path: testInfo.outputPath('published-panel.png'), contentType: 'image/png' })
    await editor.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
    await section(editor, 'Contenido')
    await editor.locator('#slug').fill(renamedSlug)
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.getByText(/Operación completada: draft/)).toBeVisible()
    await editorialAction(editor, 'Enviar a revisión')
    await expect(editor.locator('.editorial-workspace').getByRole('alert')).toContainText('Documente motivo')
    await expect(editor.locator('#slug')).toHaveValue(renamedSlug)
    await expect(editor.getByTestId('derived-route')).toContainText(renamed)
    await expect(editor.locator('.status-pill').filter({ hasText: 'Ruta publicada:' })).toContainText(pathname)
    await section(editor, 'SEO y relaciones')
    await editor.locator('[id="routeChange.reason"]').fill('Development route change')
    await editor.locator('[id="routeChange.decision"]').selectOption('redirect-proposal')
    await editor.locator('[id="routeChange.note"]').fill('Identity links preserved. No public redirect is activated.')
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.getByText(/Operación completada: draft/)).toBeVisible()
    await editorialAction(editor, 'Enviar a revisión')
    await expect(editor.getByText(/Operación completada: in-review/)).toBeVisible()
    await reviewer.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
    await publisher.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
    await reviewAndPublish(reviewer, publisher, 'pages', title)
    await expect(publisher.locator('.status-pill').filter({ hasText: 'Ruta publicada:' })).toContainText(renamed)
    await publisher.getByText('Historial de decisiones y rutas', { exact: true }).click()
    await expect(publisher.getByText(/Development route change/)).toBeVisible()
    await publisher.screenshot({ path: testInfo.outputPath('route-history-panel.png'), fullPage: true })
    // Foreign site and technical path feedback are visible without granting any authority.
    await section(editor, 'Contenido')
    await editor.getByLabel('Documento', { exact: true }).selectOption('')
    await editor.locator('#title').fill('Reserved route fixture')
    await editor.locator('#slug').fill('api')
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.locator('.editorial-workspace').getByRole('alert')).toContainText('reservada')
    const sites = editor.getByTestId('site-selector')
    await expect(sites.locator('option')).toHaveCount(2)
    await expect(sites.locator('option[value="ter10-sandbox"]')).toHaveCount(1)
    await expect(sites.locator('option[value="ter10-en"]')).toHaveCount(1)
    await expect(sites.locator('option[value="ter10-other"]')).toHaveCount(0)
  } finally { await Promise.allSettled(contexts.map(context => context.close())) }
})

test('tour itinerary and FAQ can be authored and published from the panel with site relations', async ({ browser }, testInfo) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  const [editor, reviewer, publisher] = await Promise.all(contexts.map(context => context.newPage()))
  const suffix = Date.now().toString(36), title = 'Panel tour fixture ' + suffix
  try {
    await login(editor, 'editor'); await login(reviewer, 'reviewer'); await login(publisher, 'publisher')
    await openModule(editor, 'tours')
    await expect(editor.locator('[id="productIdentity"]')).toBeVisible()
    for (const [field, text] of Object.entries({ title, summary: 'Development only; not a commercial offer', body: 'Salkantay development fixture', pathname: `/panel-tour-${suffix}/`, productIdentity: 'panel-product-' + suffix, durationDays: '5', 'seo.title': title, 'seo.description': 'Development fixture, not an approved commercial offer' })) { await fieldSection(editor, field); await editor.locator(`[id="${field}"]`).fill(text) }
    await editor.locator('[id="seo.indexIntent"]').selectOption('noindex')
    await section(editor, 'Contenido')
    await editor.getByRole('button', { name: 'Añadir Itinerario', exact: true }).click()
    await editor.locator('[id="itinerary.0.stage"]').fill('1')
    await editor.locator('[id="itinerary.0.title"]').fill('Preparation fixture')
    await editor.locator('[id="itinerary.0.description"]').fill('Confirm with Operations before any commercial use')
    await editor.getByRole('button', { name: 'Añadir Preguntas frecuentes', exact: true }).click()
    await editor.locator('[id="faq.0.question"]').fill('Is this an approved offer?')
    await editor.locator('[id="faq.0.answer"]').fill('No. This is a development fixture.')
    await section(editor, 'SEO y relaciones')
    await editor.locator('[id="destinations"]').selectOption({ label: 'Destinos: Cusco development fixture' })
    await editor.locator('[id="experiences"]').selectOption({ label: 'Experiencias: Trekking development fixture' })
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.getByText(/Operación completada: draft/)).toBeVisible()
    await editorialAction(editor, 'Enviar a revisión')
    await expect(editor.getByText(/Operación completada: in-review/)).toBeVisible()
    await reviewAndPublish(reviewer, publisher, 'tours', title)
    await section(publisher, 'Contenido')
    await expect(publisher.locator('[id="itinerary.0.description"]')).toHaveText('Confirm with Operations before any commercial use')
    await publisher.screenshot({ path: testInfo.outputPath('published-tour-panel.png'), fullPage: true })
    await testInfo.attach('Published tour with itinerary and FAQ', { path: testInfo.outputPath('published-tour-panel.png'), contentType: 'image/png' })
  } finally { await Promise.allSettled(contexts.map(context => context.close())) }
})


test('unsaved article and itinerary survive cancelled selection, reload, save failure and stale requests', async ({ page }, testInfo) => {
  await login(page, 'editor', 'articles')
  await expect(page.locator('[id="authorName"]')).toBeVisible()
  const longGuide = 'Extensive SEO guide paragraph. '.repeat(150)
  await page.locator('[id="body"]').fill(longGuide)
  await page.locator('[id="title"]').fill('Unsaved guide fixture')
  // A: switch site and stay, preserving the entire rich document.
  const confirming = page.waitForEvent('dialog')
  const selecting = page.getByTestId('site-selector').selectOption('ter10-sandbox')
  const siteConfirmation = await confirming
  expect(siteConfirmation.type()).toBe('confirm')
  expect(siteConfirmation.message()).toContain('cambios sin guardar')
  await siteConfirmation.dismiss()
  await selecting
  await expect(page.locator('[id="body"]')).toHaveText(longGuide.trim())
  await expect(page.getByTestId('site-selector')).toHaveValue('ter10-en')
  // Relationship search is a read and must not demand a discard decision.
  await section(page, 'SEO y relaciones')
  await page.getByLabel('Buscar relaciones por título').fill('Cusco')
  await page.getByRole('button', { name: 'Buscar contenidos relacionados', exact: true }).click()
  await expect(page.getByText('Selecciones relacionadas actualizadas.', { exact: false })).toBeVisible()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await section(page, 'Contenido')
  await expect(page.locator('[id="body"]')).toHaveText(longGuide.trim())
  // F: explicit reload decision; Escape is also an accessible way to stay.
  await page.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[id="body"]')).toHaveText(longGuide.trim())
  // D: failed writes retain dirty state and support retry.
  await page.route('**/api/articles/editorial', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'Injected save failure' }] }) }))
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.locator('.editorial-workspace').getByRole('alert')).toContainText('Injected save failure')
  await expect(page.locator('[id="body"]')).toHaveText(longGuide.trim())
  await expect(page.getByLabel('Estado del documento').getByText('Cambios sin guardar', { exact: true })).toBeVisible()
  await page.unroute('**/api/articles/editorial')
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible()
  // C: server-confirmed save clears the warning; navigation succeeds directly.
  await page.getByLabel('Tipo de contenido', { exact: true }).selectOption('tours')
  await expect(page.locator('[id="productIdentity"]')).toBeVisible()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await page.getByRole('button', { name: 'Añadir Itinerario', exact: true }).click()
  await page.locator('[id="itinerary.0.description"]').fill('Unsubmitted itinerary changes')
  // B: selecting another document must preserve the itinerary when staying.
  await page.getByLabel('Documento', { exact: true }).selectOption({ label: 'Development fixture tours' })
  await page.getByRole('button', { name: 'Continuar editando', exact: true }).click()
  await expect(page.locator('[id="itinerary.0.description"]')).toHaveText('Unsubmitted itinerary changes')
  // TER-43: the guard cancels the traversal (Navigation API) instead of
  // inserting history sentinels; bound Playwright's wait for a navigation that
  // must not happen and assert the dialog and the intact content.
  await page.goBack({ timeout: 2000 }).catch(error => expect(error.message).toMatch(/Timeout|ERR_ABORTED|interrupted/))
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar editando', exact: true }).click()
  await expect(page.locator('[id="itinerary.0.description"]')).toHaveText('Unsubmitted itinerary changes')
  const unload = page.waitForEvent('dialog')
  // Chromium cancels the navigation; Playwright may leave reload waiting for a
  // load event that must never occur. Bound that wait and still assert the
  // actual beforeunload dialog and intact local content below.
  const reloading = page.reload({ timeout: 2000 }).catch(error => {
    expect(error.message).toMatch(/Timeout|ERR_ABORTED|interrupted/)
  })
  const confirmation = await unload
  expect(confirmation.type()).toBe('beforeunload')
  await confirmation.dismiss(); await reloading
  await expect(page.locator('[id="itinerary.0.description"]')).toHaveText('Unsubmitted itinerary changes')
  // Panel navigation links use the same decision.
  const menu = page.getByRole('button', { name: 'Abrir Menú', exact: true })
  if (await menu.isVisible()) await menu.click()
  // TER-43: Páginas is an expandable module; its submodule link is guarded.
  const modules = page.getByRole('navigation', { name: 'Módulos principales' })
  await modules.getByRole('button', { name: 'Páginas', exact: true }).click()
  await modules.getByRole('link', { name: 'Todas las páginas', exact: true }).click()
  await page.getByRole('button', { name: 'Continuar editando', exact: true }).click()
  await expect(page.locator('[id="itinerary.0.description"]')).toHaveText('Unsubmitted itinerary changes')
  const close = page.getByRole('button', { name: 'Cerrar Menú', exact: true }); if (await close.isVisible()) await close.click()
  // Discard is deliberate. E: a delayed old selection cannot replace the latest.
  await page.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
  await page.getByRole('button', { name: 'Descartar y continuar', exact: true }).click()
  await expect(page.locator('[id="itinerary.0.description"]')).toHaveCount(0)
  let release!: () => void
  const delayed = new Promise<void>(resolve => { release = resolve })
  let seen!: () => void
  const started = new Promise<void>(resolve => { seen = resolve })
  let delivered!: () => void
  const finished = new Promise<void>(resolve => { delivered = resolve })
  await page.route('**/api/editorial/workspace?*', async route => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('collection') === 'articles' && url.searchParams.get('mode') !== 'choices') {
      const response = await route.fetch(); seen(); await delayed
      await route.fulfill({ response }).catch(() => {})
      delivered()
    } else await route.continue()
  })
  await page.getByLabel('Tipo de contenido', { exact: true }).selectOption('articles')
  await started
  await page.getByLabel('Tipo de contenido', { exact: true }).selectOption('destinations')
  await expect(page.locator('[id="geographicDescription"]')).toBeVisible()
  release()
  await finished
  await expect(page.getByLabel('Tipo de contenido', { exact: true })).toHaveValue('destinations')
  await expect(page.locator('[id="geographicDescription"]')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('unsaved-and-stale-protection.png'), fullPage: true })
})

test('structured article authored with Lexical controls survives reopen, edit, independent review and exact publication', async ({ browser }, testInfo) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  const [editor, reviewer, publisher] = await Promise.all(contexts.map(context => context.newPage()))
  const title = 'Structured panel article ' + Date.now().toString(36)
  try {
    await login(editor, 'editor'); await login(reviewer, 'reviewer'); await login(publisher, 'publisher')
    await openModule(editor, 'articles')
    await expect(editor.locator('[id="authorName"]')).toBeVisible()
    for (const [field, value] of Object.entries({ title, summary: 'Structured SEO fixture', pathname: '/structured-panel-' + Date.now().toString(36) + '/', 'seo.title': title, 'seo.description': 'No commercial offer', primaryTopic: 'Preparation', searchIntent: 'Information', authorName: 'Fixture writer' })) { await fieldSection(editor, field); await editor.locator(`[id="${field}"]`).fill(value) }
    await section(editor, 'SEO y relaciones')
    await editor.locator('[id="seo.indexIntent"]').selectOption('noindex')
    await section(editor, 'Contenido')
    await editor.locator('[id="editorialKind"]').selectOption('guide')
    const body = editor.locator('[id="body"]'), tools = editor.getByRole('group', { name: 'Formato de body', exact: true })
    const newParagraph = async () => { await body.press('Control+End'); await body.press('Enter'); await tools.getByRole('button', { name: 'Párrafo', exact: true }).click() }
    await body.fill('Heading two'); await tools.getByRole('button', { name: 'H2', exact: true }).click()
    await newParagraph(); await editor.keyboard.type('Heading three'); await tools.getByRole('button', { name: 'H3', exact: true }).click()
    await newParagraph(); await editor.keyboard.type('Ordered item'); await tools.getByRole('button', { name: 'Lista ordenada', exact: true }).click()
    await body.press('End'); await body.press('Enter'); await body.press('Enter')
    await tools.getByRole('button', { name: 'Párrafo', exact: true }).click(); await editor.keyboard.type('Bullet item'); await tools.getByRole('button', { name: 'Lista sin orden', exact: true }).click()
    await body.press('End'); await body.press('Enter'); await body.press('Enter')
    await tools.getByRole('button', { name: 'Párrafo', exact: true }).click(); await editor.keyboard.type('A quotation'); await tools.getByRole('button', { name: 'Cita', exact: true }).click()
    await newParagraph(); await editor.keyboard.type('Bold and italic')
    await body.press('Home'); await body.press('Shift+End')
    await expect(tools.getByRole('button', { name: 'Negrita', exact: true })).toHaveAttribute('aria-pressed', 'false')
    await tools.getByRole('button', { name: 'Negrita', exact: true }).click(); await tools.getByRole('button', { name: 'Énfasis', exact: true }).click()
    await expect(tools.getByRole('button', { name: 'Negrita', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(tools.getByRole('button', { name: 'Énfasis', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await newParagraph(); await editor.keyboard.type('Editable paragraph')
    await newParagraph(); await editor.keyboard.type('Internal link')
    await body.press('Home'); await body.press('Shift+End')
    await editor.locator('[id="body-link"]').selectOption({ label: 'pages: Salkantay commercial hub fixture' })
    await editor.getByRole('group', { name: 'Enlaces de body', exact: true }).getByRole('button', { name: 'Aplicar enlace', exact: true }).click()
    await expect(body.locator('a')).toHaveText('Internal link')
    await expect(body.locator('h2')).toHaveText('Heading two'); await expect(body.locator('h3')).toHaveText('Heading three')
    await expect(body.locator('ol li')).toContainText('Ordered item'); await expect(body.locator('ul li')).toContainText('Bullet item')
    await expect(body.locator('blockquote')).toContainText('A quotation'); await expect(body.locator('a')).toHaveText('Internal link')
    const savedResponse = editor.waitForResponse(response => response.url().endsWith('/api/articles/editorial') && response.request().method() === 'POST')
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    const result = await (await savedResponse).json()
    await expect(editor.getByText(/Operación completada: draft/)).toBeVisible()
    const draft = await (await editor.request.get(`/api/articles/${result.id}?draft=true&depth=0`)).json()
    await editor.getByLabel('Documento', { exact: true }).selectOption('')
    await editor.getByLabel('Documento', { exact: true }).selectOption(String(result.id))
    await expect(body.locator('h2')).toHaveText('Heading two')
    await body.press('Control+End'); await editor.keyboard.type(' edited')
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.getByText(/Operación completada: draft/)).toBeVisible()
    const revised = await (await editor.request.get(`/api/articles/${result.id}?draft=true&depth=0`)).json()
    expect(revised.body.root.children.slice(0, -1)).toEqual(draft.body.root.children.slice(0, -1))
    await editorialAction(editor, 'Enviar a revisión')
    await expect(editor.getByText(/Operación completada: in-review/)).toBeVisible()
    await reviewAndPublish(reviewer, publisher, 'articles', title)
    const published = await (await publisher.request.get(`/api/articles/${result.id}?draft=false&depth=0`)).json()
    expect(published.body).toEqual(revised.body)
    await publisher.screenshot({ path: testInfo.outputPath('structured-article-published.png'), fullPage: true })
    await testInfo.attach('Exact approved Lexical tree', { body: JSON.stringify(published.body, null, 2), contentType: 'application/json' })
  } finally { await Promise.allSettled(contexts.map(context => context.close())) }
})

test('acknowledged save followed by failed refresh retains changes and retries without duplicate creation', async ({ page }) => {
  await login(page, 'editor')
  await page.locator('[id="title"]').fill('Acknowledged save fixture')
  await page.locator('[id="body"]').fill('Preserve this work even if the refresh fails')
  const commands: string[] = []
  page.on('request', request => { if (request.url().endsWith('/api/pages/editorial')) commands.push(request.postDataJSON().action) })
  let failRefresh = true
  await page.route('**/api/editorial/workspace?*', async route => {
    if (new URL(route.request().url()).searchParams.has('id') && failRefresh) {
      failRefresh = false
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'Refresh failed after commit' }] }) })
    } else await route.continue()
  })
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).dblclick()
  await expect(page.locator('.editorial-workspace').getByRole('alert')).toContainText('Refresh failed after commit')
  await expect(page.locator('[id="body"]')).toHaveText('Preserve this work even if the refresh fails')
  await expect(page.getByLabel('Estado del documento').getByText('Cambios sin guardar', { exact: true })).toBeVisible()
  const menu = page.getByRole('button', { name: 'Abrir Menú', exact: true })
  if (await menu.isVisible()) await menu.click()
  // TER-43: Categorías is an expandable module; its listing link is guarded.
  const modules = page.getByRole('navigation', { name: 'Módulos principales' })
  await modules.getByRole('button', { name: 'Categorías', exact: true }).click()
  await modules.getByRole('link', { name: 'Todas las categorías', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar y continuar', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Categorías', exact: true })).toBeVisible()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  expect(commands).toEqual(['create', 'edit'])
})

test('home requires root in the panel while different sites own independent roots', async ({ page }) => {
  await login(page, 'editor')
  await selectSite(page, 'ter10-sandbox')
  const publishedRoot = await page.request.get('/public/v1/content?siteId=ter10-en&pathname=%2F')
  expect(publishedRoot.status()).toBe(200)
  expect(await publishedRoot.json()).toMatchObject({ siteId: 'ter10-en', pathname: '/', title: 'Home development fixture' })
  await openModule(page, 'categories')
  const categoryTitle = 'Sandbox home category ' + Date.now()
  await page.locator('#title').fill(categoryTitle)
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible()
  await openModule(page, 'pages')
  await expect(page.locator('#page-profile')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Guardar borrador', exact: true })).toBeEnabled()
  // Reuse this site's fixture if a local rerun already reserved its root.
  const existing = page.getByLabel('Documento', { exact: true }).locator('option').filter({ hasText: 'Sandbox home fixture' })
  if (await existing.count()) {
    await page.getByLabel('Documento', { exact: true }).selectOption({ label: 'Sandbox home fixture' })
    await expect(page.locator('[id="title"]')).toHaveValue('Sandbox home fixture')
  }
  await page.locator('[id="title"]').fill('Sandbox home fixture')
  await page.locator('#page-profile').selectOption('home')
  await expect(page.locator('#pathname')).toHaveCount(0)
  await page.locator('#slug').fill('sandbox-home')
  const category = page.locator('#primaryCategory')
  await category.selectOption({ label: 'Categorías: ' + categoryTitle })
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.locator('.editorial-workspace').getByRole('alert')).toContainText('La portada no puede pertenecer a una categoría')
  await category.selectOption('')
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible()
  await expect(page.getByTestId('derived-route').locator('strong')).toHaveText('/')
})

test('required selection stays a draft until completed, independently reviewed and published', async ({ browser }, testInfo) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  const [editor, reviewer, publisher] = await Promise.all(contexts.map(context => context.newPage()))
  const suffix = Date.now().toString(36), title = 'Required selection panel ' + suffix
  try {
    await login(editor, 'editor'); await login(reviewer, 'reviewer'); await login(publisher, 'publisher')
    for (const [field, value] of Object.entries({ title, summary: 'Required selection fixture', body: 'Original fixture', slug: `required-selection-${suffix}`, 'seo.title': title, 'seo.description': 'Development fixture' })) { await fieldSection(editor, field); await editor.locator(`[id="${field}"]`).fill(value) }
    await editor.locator('[id="seo.indexIntent"]').selectOption('noindex')
    await section(editor, 'Contenido')
    await editor.locator('#page-profile').selectOption('commercial-hub')
    await editor.getByRole('button', { name: 'Añadir Contenido relacionado', exact: true }).click()
    await editor.locator('[id="sections.0.heading"]').fill('Required items')
    await editor.locator('[id="sections.0.items"]').selectOption([])
    const savedResponse = editor.waitForResponse(response => response.url().endsWith('/api/pages/editorial') && response.request().method() === 'POST')
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    const saved = await (await savedResponse).json()
    await expect(editor.getByText(/Operación completada: draft/)).toBeVisible()
    await editorialAction(editor, 'Enviar a revisión')
    await expect(editor.locator('.editorial-workspace').getByRole('alert')).toContainText('sections.items es obligatorio')
    await expect(editor.locator('[id="sections.0.heading"]')).toHaveValue('Required items')
    await openDocument(reviewer, 'pages', title)
    await expectNoPublicationAction(reviewer, 'Aprobar versión', 'Borrador')
    const sections = editor.getByRole('group', { name: 'Contenido', exact: true })
    const componentLabels = ['Encabezado', 'Texto enriquecido', 'Preguntas frecuentes', 'Imagen', 'Vídeo', 'Galería', 'Lista',
      'Enlaces', 'Tabla', 'Llamada a la acción', 'Contenido relacionado', 'Texto con encabezado (v1)']
    await expect(sections.getByRole('button', { name: /^Añadir / })).toHaveText(componentLabels.map(label => 'Añadir ' + label))
    const items = editor.locator('[id="sections.0.items"]')
    await expect(items.getByRole('option', { name: /Other site private home/ })).toHaveCount(0)
    await items.selectOption({ label: 'Tours: Development fixture tours' })
    await sections.getByRole('button', { name: 'Añadir Texto con encabezado (v1)', exact: true }).click()
    await editor.locator('[id="sections.1.heading"]').fill('Introduction')
    await editor.locator('[id="sections.1.body"]').fill('Approved prose fixture')
    await sections.getByRole('button', { name: 'Subir 2 Texto con encabezado (v1)', exact: true }).click()
    await expect(editor.locator('[id="sections.0.body"]')).toHaveText('Approved prose fixture')
    await sections.getByRole('button', { name: 'Añadir Texto con encabezado (v1)', exact: true }).click()
    await sections.getByRole('button', { name: 'Quitar 3 Texto con encabezado (v1)', exact: true }).click()
    await expect(editor.locator('[id="sections.2.heading"]')).toHaveCount(0)
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.getByText(/Operación completada: draft/)).toBeVisible()
    const snapshot = await (await editor.request.get(`/api/pages/${saved.id}?draft=true&depth=0`)).json()
    await editorialAction(editor, 'Enviar a revisión')
    await expect(editor.getByText(/Operación completada: in-review/)).toBeVisible()
    await reviewAndPublish(reviewer, publisher, 'pages', title)
    const published = await (await publisher.request.get(`/api/pages/${saved.id}?draft=false&depth=0`)).json()
    expect(published.sections.map((row: { blockType: string }) => row.blockType)).toEqual(['prose', 'selection'])
    expect(published.sections).toEqual(snapshot.sections)
    await publisher.screenshot({ path: testInfo.outputPath('required-selection-published.png'), fullPage: true })
    await testInfo.attach('Approved required selection', { body: JSON.stringify(published.sections), contentType: 'application/json' })
  } finally { await Promise.allSettled(contexts.map(context => context.close())) }
})

test('editor saves a private category with a parent from the selected site', async ({ page }) => {
  await login(page, 'editor')
  await openModule(page, 'categories')
  await section(page, 'SEO y relaciones')
  const parent = page.locator('[id="parent"]')
  await expect(parent).toBeVisible()
  await expect(page.locator('[id="pathname"]')).toHaveCount(0)
  await expect(parent.getByRole('option', { name: /Foreign private term/ })).toHaveCount(0)
  await parent.selectOption({ label: 'Categorías: Root' })
  await section(page, 'Contenido')
  const title = 'Categoría de prueba ' + Date.now()
  await page.locator('[id="title"]').fill(title)
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible()
  await page.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
  await expect(page.locator('[id="title"]')).toHaveValue(title)
  await expect(parent.locator('option:checked')).toHaveText('Categorías: Root')
  await expect(page.locator('[id="indexIntent"]')).toHaveValue('noindex')
  const state = page.locator('.status-pill').filter({ hasText: 'Estado:' })
  await expect(state).toHaveText(/Estado: Borrador/)
  const before = await page.locator('.status-pill').filter({ hasText: 'Versión:' }).textContent()
  await page.getByLabel('Orden editorial').fill('17')
  await page.getByLabel('Slug', { exact: true }).fill('TÉRMINO de panel ' + Date.now())
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page.locator('.status-pill').filter({ hasText: 'Versión:' })).not.toHaveText(before ?? '')
  await expect(state).toHaveText(/Estado: Borrador/)
  await expect(page.getByLabel('Orden editorial')).toHaveValue('17')
  await expect(page.getByLabel('Slug', { exact: true })).toHaveValue(/^termino-de-panel-\d+$/)
  await editorialAction(page, 'Enviar a revisión')
  await expect(page.getByText(/Operación completada: in-review/)).toBeVisible()
})

test('workspace enforces image vs PDF selection, exposes safe labels, and supports accessible up/down reordering', async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()])
  const [editor, reviewer, publisher] = await Promise.all(contexts.map(context => context.newPage()))
  const suffix = Date.now().toString(36)
  const pdfTitle = 'Guía PDF panel ' + suffix
  const pageTitle = 'Media y orden panel ' + suffix
  try {
    // Prepare a disposable PDF in the site media panel so both Image and PDF exist for this site.
    const mediaPrep = await browser.newPage()
    try {
      await mediaPrep.goto('/admin/login')
      await mediaPrep.locator('input[name="email"]').fill('ter10-editor@example.test')
      await mediaPrep.locator('input[name="password"]').fill('ter10-disposable-editorial-password')
      await mediaPrep.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
      await mediaPrep.waitForURL('**/admin')
      await selectSite(mediaPrep, 'ter10-en')
      await mediaPrep.goto('/admin/medios')
      await mediaPrep.getByRole('combobox', { name: 'Sitio', exact: true }).selectOption('ter10-en')
      await mediaPrep.getByLabel('Título en el idioma del sitio').fill(pdfTitle)
      await mediaPrep.getByLabel('Texto alternativo o descripción').fill('Documento PDF de prueba')
      await mediaPrep.getByLabel('Titular de derechos').fill('Equipo de prueba')
      await mediaPrep.getByLabel('Licencia', { exact: true }).fill('Solo pruebas')
      await mediaPrep.getByLabel('Evidencia del permiso').fill('PDF sintético para pruebas de workspace')
      const source = await browser.newPage()
      const pdf = await source.pdf()
      await source.close()
      await mediaPrep.locator('input[type=file]').setInputFiles({ name: 'workspace-guide.pdf', mimeType: 'application/pdf', buffer: pdf })
      await mediaPrep.getByRole('button', { name: 'Crear borrador' }).click()
      await expect(mediaPrep.getByRole('main').getByRole('status')).toContainText('draft')
    } finally { await mediaPrep.close() }

    await login(editor, 'editor'); await login(reviewer, 'reviewer'); await login(publisher, 'publisher')

    // Safe field label from server schema applies on site-settings without falling back to generic "Título".
    await openModule(editor, 'site-settings')
    await expect(editor.getByLabel('Nombre de marca *')).toBeVisible()

    // Taxonomy image field only offers approved/published images, never PDFs.
    await openModule(editor, 'categories')
    await expect(editor.locator('[id="image"] option').filter({ hasText: pdfTitle })).toHaveCount(0)

    // Pages: governed-image excludes PDFs, mediaReferences filters Image vs PDF by usage, and up/down controls reorder accessibly.
    await openModule(editor, 'pages')
    for (const [field, value] of Object.entries({
      title: pageTitle,
      summary: 'Development fixture for media kind and reorder controls',
      body: 'Workspace verification content',
      slug: `panel-media-reorder-${suffix}`,
      'seo.title': pageTitle,
      'seo.description': 'Development fixture only',
    })) { await fieldSection(editor, field); await editor.locator(`[id="${field}"]`).fill(value) }
    await editor.locator('[id="seo.indexIntent"]').selectOption('noindex')
    await section(editor, 'Contenido')
    await editor.locator('#page-profile').selectOption('library')

    const sections = editor.getByRole('group', { name: 'Contenido', exact: true })
    await sections.getByRole('button', { name: 'Añadir Imagen', exact: true }).click()
    await editor.locator('[id="sections.0.heading"]').fill('Imagen gobernada')
    await expect(editor.locator('[id="sections.0.image"] option').filter({ hasText: pdfTitle })).toHaveCount(0)
    const imageOption = await editor.locator('[id="sections.0.image"] option').filter({ hasText: 'Imagen' }).first().getAttribute('value')
    expect(imageOption).toBeTruthy()
    await editor.locator('[id="sections.0.image"]').selectOption(imageOption!)

    // Single block has both Subir 1 and Bajar 1 disabled.
    await expect(sections.getByRole('button', { name: 'Subir 1 Imagen', exact: true })).toBeDisabled()
    await expect(sections.getByRole('button', { name: 'Bajar 1 Imagen', exact: true })).toBeDisabled()

    await sections.getByRole('button', { name: 'Añadir Texto con encabezado (v1)', exact: true }).click()
    await editor.locator('[id="sections.1.heading"]').fill('Bloque texto')
    await editor.locator('[id="sections.1.body"]').fill('Contenido movido arriba')

    // Move row 1 down with Bajar 1 and verify order & focus management.
    await expect(sections.getByRole('button', { name: 'Bajar 1 Imagen', exact: true })).toBeEnabled()
    await sections.getByRole('button', { name: 'Bajar 1 Imagen', exact: true }).click()
    await expect(editor.locator('[id="sections.0.body"]')).toHaveText('Contenido movido arriba')
    await expect(editor.locator('[id="sections.1.heading"]')).toHaveValue('Imagen gobernada')
    await expect(sections.getByRole('button', { name: 'Bajar 2 Imagen', exact: true })).toBeDisabled()
    await expect(sections.getByRole('button', { name: 'Subir 2 Imagen', exact: true })).toBeFocused()

    // mediaReferences filters by usage: gallery -> image only; document -> PDF only.
    await section(editor, 'SEO y relaciones')
    const mediaRefs = editor.getByRole('group', { name: /Referencias de medios/ })
    await mediaRefs.getByRole('button', { name: /Añadir Referencias de medios/ }).click()
    await editor.locator('[id="mediaReferences.0.usage"]').selectOption('gallery')
    await expect(editor.locator('[id="mediaReferences.0.asset"] option').filter({ hasText: pdfTitle })).toHaveCount(0)
    await editor.locator('[id="mediaReferences.0.usage"]').selectOption('document')
    const pdfOption = await editor.locator('[id="mediaReferences.0.asset"] option').filter({ hasText: pdfTitle }).first().getAttribute('value')
    expect(pdfOption).toBeTruthy()
    await expect(editor.locator('[id="mediaReferences.0.asset"] option').filter({ hasText: '[Imagen' })).toHaveCount(0)
    await editor.locator('[id="mediaReferences.0.asset"]').selectOption(pdfOption!)

    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.getByText(/Operación completada: draft/)).toBeVisible()

    // Reviewer sees read-only disabled reorder controls.
    await openDocument(reviewer, 'pages', pageTitle)
    await expect(reviewer.getByRole('group', { name: 'Contenido', exact: true }).getByRole('button', { name: 'Subir 2 Imagen', exact: true })).toBeDisabled()
    await expect(publisher.locator('body')).toBeVisible()
  } finally { await Promise.allSettled(contexts.map(context => context.close())) }
})
