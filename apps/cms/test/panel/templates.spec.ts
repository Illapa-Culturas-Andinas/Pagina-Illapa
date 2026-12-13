import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { editorialSection as tab, openModule, openNewEditorial, selectEditorialDocument, selectSite } from './editorial-context'

/** TER-46/47 acceptance scenarios 4–8 in a real browser: CMS panel (runtime
 * role illapa_app), public API v2 and the Next.js QA route. Requires
 * unified-e2e-setup.ts + ter46-e2e-setup.ts on a disposable database; enabled
 * with TER46_E2E=1. Every name carries a stamp, so the suite is re-runnable. */
test.skip(process.env.TER46_E2E !== '1', 'Requires the TER-46 E2E stack (TER46_E2E=1)')
test.describe.configure({ mode: 'serial' })
const contexts: BrowserContext[] = []
test.afterEach(async ({}, info) => {
  const owned = contexts.splice(0)
  try {
    if (info.status !== info.expectedStatus) for (const [index, context] of owned.entries()) {
      for (const [pageIndex, page] of context.pages().entries()) {
        const path = info.outputPath(`template-context-${index}-${pageIndex}.png`)
        await page.screenshot({ path, fullPage: true }).then(() => info.attach(`template-context-${index}-${pageIndex}`, { path, contentType: 'image/png' })).catch(() => {})
      }
    }
  } finally { await Promise.allSettled(owned.map(context => context.close())) }
})

const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const webBase = process.env.WEB_QA_URL ?? 'http://127.0.0.1:3100'
const stamp = Date.now().toString(36)
const templateTitle = `Ficha QA ${stamp}`
const markets = [
  { siteId: 'illapa-en', market: 'en', faqs: 1, stages: 2, title: `Lima en ${stamp}`, slug: `lima-en-${stamp}` },
  { siteId: 'illapa-es', market: 'es', faqs: 3, stages: 1, title: `Lima es ${stamp}`, slug: `lima-es-${stamp}` },
  { siteId: 'illapa-pt', market: 'pt', faqs: 2, stages: 3, title: `Lima pt ${stamp}`, slug: `lima-pt-${stamp}` },
] as const
type Dto = { components: { type: string; items?: unknown[]; stages?: unknown[]; instance?: { id: string; origin: string; slotId?: string } }[]
  composition: { page: { id: string; version: string }; template: { id: string; version: number; mode: string } | null } }

async function login(browser: Browser, role: string): Promise<Page> {
  const context = await browser.newContext()
  contexts.push(context)
  const page = await context.newPage()
  page.on('dialog', dialog => void dialog.accept())
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`${prefix}-${role}@example.test`)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  if (['editor', 'reviewer', 'publisher'].includes(role)) await expect(page.getByTestId('site-selector')).toHaveValue(/^illapa-/, { timeout: 30000 })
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
async function openDocument(page: Page, title: string) {
  await openModule(page, 'pages')
  await selectEditorialDocument(page, title)
  await expect(page.locator('[id="title"]')).toHaveValue(title)
  await tab(page, 'Composición y componentes')
}
async function govern(editor: Page, reviewer: Page, publisher: Page, title: string) {
  await transition(editor, 'Enviar a revisión', 'in-review')
  await openDocument(reviewer, title)
  await transition(reviewer, 'Aprobar versión', 'approved')
  await openDocument(publisher, title)
  await transition(publisher, 'Publicar versión aprobada', 'published')
}
async function basics(page: Page, title: string, slug: string, market: string) {
  await page.locator('[id="title"]').fill(title)
  await page.locator('[id="summary"]').fill(`Resumen ${market}`)
  await page.locator('[id="body"]').fill(`Introducción de página ${market}`)
  await page.locator('[id="slug"]').fill(slug)
  await tab(page, 'SEO y relaciones')
  await page.locator('[id="seo.title"]').fill(`${title} | QA`)
  await page.locator('[id="seo.description"]').fill(`Descripción ${market}`)
  await page.locator('[id="seo.indexIntent"]').selectOption('noindex')
  await tab(page, 'Composición y componentes')
}
async function v2(page: Page, siteId: string, slug: string): Promise<Dto> {
  const response = await page.request.get(`/public/v2/page?siteId=${siteId}&pathname=${encodeURIComponent(`/${slug}/`)}`)
  expect(response.status()).toBe(200)
  return response.json()
}
const types = (dto: Dto) => dto.components.slice(1).map(component => component.type)
async function chooseOption(page: Page, select: string, text: string) {
  const value = await page.locator(`${select} option`, { hasText: text }).first().getAttribute('value')
  await page.locator(select).selectOption(value!)
}

async function openTemplates(page: Page, title?: string, creation = false) {
  // M1: `/admin/plantillas` is the listing; the empty form needs the explicit creation view.
  await page.goto(creation ? '/admin/plantillas?vista=nuevo' : '/admin/plantillas')
  await expect(page.getByRole('heading', { level: 1, name: 'Plantillas globales' })).toBeVisible()
  if (creation) await expect(page.locator('#template-title')).toBeVisible()
  if (!title) return
  const value = await page.locator('#template-select option', { hasText: title }).first().getAttribute('value')
  await page.locator('#template-select').selectOption(value!)
  await expect(page.locator('#template-title')).toHaveValue(title)
}
async function templateStep(page: Page, button: string, state: string) {
  await page.getByRole('button', { name: button, exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: `Estado: ${state}` })).toBeVisible({ timeout: 30000 })
}
async function publishTemplate(page: Page, direct = false) {
  await page.locator('#impact-reviewed').check()
  await templateStep(page, direct ? 'Publicar directamente (administración global)' : 'Publicar revisión aprobada', 'Publicada')
}
async function reviewTemplate(admin: Page, admin2: Page, title: string) {
  await templateStep(admin, 'Enviar plantilla a revisión', 'En revisión')
  // Separation of duties: the author's approval is refused by the server.
  await admin.getByRole('button', { name: 'Aprobar revisión de plantilla', exact: true }).click()
  await expect(admin.locator('.editorial-message--error')).toBeVisible({ timeout: 30000 })
  await expect(admin.locator('.status-pill', { hasText: 'Estado:' })).toHaveText('Estado: En revisión')
  await openTemplates(admin2, title)
  await templateStep(admin2, 'Aprobar revisión de plantilla', 'Aprobada')
  await openTemplates(admin, title)
  await publishTemplate(admin)
}

test('4–5: one template, pages of three sites with their own FAQ and itinerary; drafts never change public pages; publication propagates the order', async ({ browser }) => {
  test.setTimeout(900000)
  const [admin, admin2, editor, reviewer, publisher] = await Promise.all(['admin', 'admin2', 'editor', 'reviewer', 'publisher'].map(role => login(browser, role)))
  // A member never reaches template authority.
  await editor.goto('/admin/plantillas')
  await expect(editor.locator('.editorial-message--error')).toContainText('Sin autoridad global sobre plantillas')
  expect((await editor.request.post('/api/templates/command', { data: { action: 'create', content: { title: 'x', mode: 'fixed', slots: [] } } })).status()).toBe(403)
  expect((await admin.request.post('/api/templates', { data: { title: 'x', mode: 'fixed' } })).status()).toBe(403)

  // Scenario 5: create the template in the CMS from catalog components.
  await openTemplates(admin, undefined, true)
  await admin.locator('#template-title').fill(templateTitle)
  await admin.locator('#template-mode').selectOption('flexible')
  for (const [type, label] of [['rich-text', 'Introducción'], ['faq', 'Preguntas frecuentes'], ['itinerary', 'Itinerario']]) {
    await admin.locator('#template-add-type').selectOption(type)
    await admin.getByRole('button', { name: 'Añadir componente a la plantilla', exact: true }).click()
    const count = await admin.locator('.template-slots > li').count()
    await admin.locator(`[id="template-slot-${count}-label"]`).fill(label)
  }
  await admin.getByRole('button', { name: 'Guardar borrador de plantilla', exact: true }).click()
  await expect(admin.getByRole('status').filter({ hasText: 'Estado: Borrador' })).toBeVisible({ timeout: 30000 })
  await reviewTemplate(admin, admin2, templateTitle)
  await admin.screenshot({ path: test.info().outputPath('template-published.png'), fullPage: true })

  // Scenario 4: same schema and renderer, different quantities per market.
  for (const market of markets) {
    for (const page of [editor, reviewer, publisher]) await selectSite(page, market.siteId)
    await openNewEditorial(editor, 'pages')
    await basics(editor, market.title, market.slug, market.market)
    await chooseOption(editor, '#template', templateTitle)
    for (const label of ['Introducción', 'Preguntas frecuentes', 'Itinerario']) await editor.getByRole('button', { name: `Activar ${label}`, exact: true }).click()
    await editor.locator('[id="sections.0.body"]').fill(`Introducción ${market.market}`)
    for (let at = 0; at < market.faqs; at++) {
      await editor.getByRole('button', { name: 'Añadir Preguntas', exact: true }).click()
      await editor.locator(`[id="sections.1.items.${at}.question"]`).fill(`Pregunta ${at + 1} ${market.market}?`)
      await editor.locator(`[id="sections.1.items.${at}.answer"]`).fill(`Respuesta ${at + 1} ${market.market}`)
    }
    for (let at = 0; at < market.stages; at++) {
      await editor.getByRole('button', { name: 'Añadir Etapas', exact: true }).click()
      await editor.locator(`[id="sections.2.stages.${at}.day"]`).fill(String(at + 1))
      await editor.locator(`[id="sections.2.stages.${at}.title"]`).fill(`Día ${at + 1} ${market.market}`)
      await editor.locator(`[id="sections.2.stages.${at}.description"]`).fill(`Etapa ${market.market}`)
    }
    await expect(editor.getByTestId('effective-order').locator('li')).toHaveText(['Introducción (plantilla)', 'Preguntas frecuentes (plantilla)', 'Itinerario (plantilla)'])
    await save(editor)
    await govern(editor, reviewer, publisher, market.title)
  }
  const before: Record<string, Dto> = {}
  for (const market of markets) {
    before[market.siteId] = await v2(admin, market.siteId, market.slug)
    expect(types(before[market.siteId])).toEqual(['rich-text', 'faq', 'itinerary'])
    expect(before[market.siteId].components[2].items).toHaveLength(market.faqs)
    expect(before[market.siteId].components[3].stages).toHaveLength(market.stages)
    expect(before[market.siteId].composition.template?.version).toBe(1)
    // One global renderer per type in Next.js; the same structure in every market.
    const web = await admin.context().newPage()
    await web.goto(`${webBase}/qa/${market.market}/${market.slug}/`)
    await expect(web.getByRole('heading', { level: 1, name: market.title })).toBeVisible()
    await expect(web.locator('details')).toHaveCount(market.faqs)
    await expect(web.getByText(`Pregunta ${market.faqs} ${market.market}?`)).toBeVisible()
    await web.close()
  }

  // Scenario 5: reorder and save a draft → no public page changes.
  await openTemplates(admin, templateTitle)
  await admin.getByRole('button', { name: 'Subir componente 3', exact: true }).click()
  await admin.getByRole('button', { name: 'Subir componente 2', exact: true }).click()
  await admin.getByRole('button', { name: 'Guardar borrador de plantilla', exact: true }).click()
  await expect(admin.getByRole('status').filter({ hasText: 'Estado: Borrador' })).toBeVisible({ timeout: 30000 })
  for (const market of markets) expect(await v2(admin, market.siteId, market.slug)).toEqual(before[market.siteId])
  // Approve and publish → every page adopts the order, with its own data and revision.
  await expect(admin.getByTestId('template-impact')).toContainText('3 páginas vinculadas en 3 sitios')
  await reviewTemplate(admin, admin2, templateTitle)
  for (const market of markets) {
    const after = await v2(admin, market.siteId, market.slug)
    expect(types(after)).toEqual(['itinerary', 'rich-text', 'faq'])
    expect(after.composition.template?.version).toBe(2)
    expect(after.composition.page).toEqual(before[market.siteId].composition.page)
    expect(after.components.find(component => component.type === 'faq')).toEqual(before[market.siteId].components[2])
  }

  await admin.goto('/admin/componentes?vista=uso&tipo=faq')
  await expect(admin.getByRole('heading', { name: 'Páginas con Preguntas frecuentes' })).toBeVisible()
  for (const { siteId } of markets) {
    const site = admin.getByRole('row').filter({ hasText: `(${siteId})` })
    await expect(site.getByRole('cell')).toHaveText([/^[1-9]\d*$/, /^[1-9]\d*$/])
  }
  const dependency = admin.getByRole('row').filter({ has: admin.getByRole('link', { name: templateTitle, exact: true }) })
  await expect(dependency.getByRole('cell')).toHaveText(['1', '1 (v2)'])
})

test('6–7: local component, promotion without duplication, hidden inherited and local instances', async ({ browser }) => {
  test.setTimeout(900000)
  const [admin, admin2, editor, reviewer, publisher] = await Promise.all(['admin', 'admin2', 'editor', 'reviewer', 'publisher'].map(role => login(browser, role)))
  const [en, es, pt] = markets
  const others = async () => ({ en: await v2(admin, en.siteId, en.slug), pt: await v2(admin, pt.siteId, pt.slug) })
  const othersBefore = await others()

  // Scenario 6: a local list on the Spanish page only.
  for (const page of [editor, reviewer, publisher]) await selectSite(page, es.siteId)
  await openDocument(editor, es.title)
  await editor.locator('#composition-add-type').selectOption('list')
  await editor.locator('#composition-add-position').selectOption({ label: 'Después de «Introducción»' })
  await editor.getByRole('button', { name: 'Añadir componente local', exact: true }).click()
  await editor.getByRole('button', { name: 'Añadir Elementos', exact: true }).click()
  await editor.locator('[id="sections.3.items.0.text"]').fill('Consejo local es')
  await save(editor)
  await govern(editor, reviewer, publisher, es.title)
  const local = await v2(admin, es.siteId, es.slug)
  expect(types(local)).toEqual(['itinerary', 'rich-text', 'list', 'faq'])
  const instance = local.components.find(component => component.type === 'list')!.instance!
  expect(instance.origin).toBe('local')
  expect(await others()).toEqual(othersBefore)

  // Promotion from the templates module.
  await admin.goto('/admin/plantillas?vista=desde-pagina') // M1: derivation and promotion live here, not in the listing
  await expect(admin.locator('#promote-site')).toBeVisible()
  await admin.locator('#promote-site').selectOption(es.siteId)
  await admin.locator('#promote-page').selectOption({ label: es.title })
  await admin.locator('#promote-instance').selectOption(instance.id)
  const templateValue = await admin.locator('#promote-template option', { hasText: templateTitle }).getAttribute('value')
  await admin.locator('#promote-template').selectOption(templateValue!)
  await admin.locator('#promote-position').selectOption('end')
  await admin.locator('#promote-label').fill('Consejos')
  await admin.getByRole('button', { name: 'Preparar incorporación', exact: true }).click()
  await expect(admin.getByRole('status').filter({ hasText: 'Incorporación preparada' })).toBeVisible({ timeout: 30000 })
  await expect(admin.locator('#template-title')).toHaveValue(templateTitle)
  // Prepared, not published: nothing public changes.
  expect(await v2(admin, es.siteId, es.slug)).toEqual(local)
  await reviewTemplate(admin, admin2, templateTitle)
  const promoted = await v2(admin, es.siteId, es.slug)
  const lists = promoted.components.filter(component => component.type === 'list')
  expect(lists).toHaveLength(1)
  expect(lists[0].instance).toEqual({ id: instance.id, origin: 'template', schemaVersion: 1, slotId: expect.any(String) })
  expect(types(promoted)).toEqual(['itinerary', 'rich-text', 'faq', 'list'])
  const inherited = await others()
  expect(types(inherited.en)).toEqual(['itinerary', 'rich-text', 'faq'])
  // Another site activates the new slot with its own data.
  for (const page of [editor, reviewer, publisher]) await selectSite(page, en.siteId)
  await openDocument(editor, en.title)
  await expect(editor.locator('.composition-slot', { hasText: 'Consejos' })).toContainText('Sin contenido')
  await editor.getByRole('button', { name: 'Activar Consejos', exact: true }).click()
  await editor.getByRole('button', { name: 'Añadir Elementos', exact: true }).click()
  await editor.locator('[id="sections.3.items.0.text"]').fill('English tip')
  await save(editor)
  await govern(editor, reviewer, publisher, en.title)
  const enList = (await v2(admin, en.siteId, en.slug)).components.find(component => component.type === 'list') as { items: string[]; instance: { slotId: string } }
  expect(enList.items).toEqual(['English tip'])
  expect(enList.instance.slotId).toBe(lists[0].instance!.slotId)

  // Scenario 7: hide the inherited FAQ and a local heading on the Portuguese page.
  for (const page of [editor, reviewer, publisher]) await selectSite(page, pt.siteId)
  await openDocument(editor, pt.title)
  await editor.locator('#composition-add-type').selectOption('heading')
  await editor.locator('#composition-add-position').selectOption('start')
  await editor.getByRole('button', { name: 'Añadir componente local', exact: true }).click()
  await editor.locator('[id="sections.3.text"]').fill('Aviso local pt')
  await save(editor)
  await govern(editor, reviewer, publisher, pt.title)
  expect(types(await v2(admin, pt.siteId, pt.slug))).toEqual(['heading', 'itinerary', 'rich-text', 'faq'])
  await openDocument(editor, pt.title)
  await editor.locator('[id="sections.1.hidden"]').check()
  await editor.locator('[id="sections.3.hidden"]').check()
  await save(editor)
  await govern(editor, reviewer, publisher, pt.title)
  const hidden = await v2(admin, pt.siteId, pt.slug)
  expect(types(hidden)).toEqual(['itinerary', 'rich-text'])
  expect(JSON.stringify(hidden)).not.toContain('Pregunta 1 pt?')
  expect(JSON.stringify(hidden)).not.toContain('Aviso local pt')
  expect((await admin.request.get(`/public/v1/content?siteId=${pt.siteId}&pathname=${encodeURIComponent(`/${pt.slug}/`)}`)).status()).toBe(404)
  const web = await admin.context().newPage()
  await web.goto(`${webBase}/qa/pt/${pt.slug}/`)
  await expect(web.getByRole('heading', { level: 1, name: pt.title })).toBeVisible()
  const html = await web.content()
  expect(html).not.toContain('Pregunta 1 pt')
  expect(html).not.toContain('Aviso local pt')
  await expect(web.locator('details')).toHaveCount(0)
  // Data kept: showing them again republishes the same content.
  await openDocument(editor, pt.title)
  await expect(editor.locator('[id="sections.1.items.1.question"]')).toHaveValue('Pregunta 2 pt?')
  await editor.locator('[id="sections.1.hidden"]').uncheck()
  await editor.locator('[id="sections.3.hidden"]').uncheck()
  await save(editor)
  await govern(editor, reviewer, publisher, pt.title)
  const shown = await v2(admin, pt.siteId, pt.slug)
  expect(types(shown)).toEqual(['heading', 'itinerary', 'rich-text', 'faq'])
  expect(shown.components.find(component => component.type === 'faq')!.items).toHaveLength(2)
  await web.reload()
  await expect(web.locator('details')).toHaveCount(2)
  await expect(web.getByText('Aviso local pt')).toBeVisible()
  await web.close()
})

test('8: free page → global template → approved and published → used by another site without copying data', async ({ browser }) => {
  test.setTimeout(900000)
  const [admin, admin2, editor, reviewer, publisher] = await Promise.all(['admin', 'admin2', 'editor', 'reviewer', 'publisher'].map(role => login(browser, role)))
  const freeTitle = `Libre en ${stamp}`, derivedTitle = `Derivada ${stamp}`, reuseTitle = `Reuso pt ${stamp}`
  for (const page of [editor, reviewer, publisher]) await selectSite(page, 'illapa-en')
  await openNewEditorial(editor, 'pages')
  await basics(editor, freeTitle, `libre-${stamp}`, 'en')
  await editor.getByRole('button', { name: 'Añadir Encabezado', exact: true }).click()
  await editor.locator('[id="sections.0.text"]').fill('Free heading EN')
  await editor.getByRole('button', { name: 'Añadir Preguntas frecuentes', exact: true }).click()
  await editor.getByRole('button', { name: 'Añadir Preguntas', exact: true }).click()
  await editor.locator('[id="sections.1.items.0.question"]').fill('Free question EN?')
  await editor.locator('[id="sections.1.items.0.answer"]').fill('Free answer EN')
  await save(editor)
  await govern(editor, reviewer, publisher, freeTitle)

  await admin.goto('/admin/plantillas?vista=desde-pagina')
  await expect(admin.locator('#derive-site')).toBeVisible()
  await admin.locator('#derive-site').selectOption('illapa-en')
  await admin.locator('#derive-page').selectOption({ label: freeTitle })
  await admin.locator('#derive-title-input').fill(derivedTitle)
  await admin.locator('#derive-mode').selectOption('fixed')
  await admin.getByRole('button', { name: 'Crear plantilla en borrador', exact: true }).click()
  await expect(admin.getByRole('status').filter({ hasText: 'Estado: Borrador' })).toBeVisible({ timeout: 30000 })
  await expect(admin.locator('#template-title')).toHaveValue(derivedTitle)
  await expect(admin.locator('.template-slots > li')).toHaveCount(2)
  await expect(admin.locator('main')).not.toContainText('Free question EN?')
  await reviewTemplate(admin, admin2, derivedTitle)

  for (const page of [editor, reviewer, publisher]) await selectSite(page, 'illapa-pt')
  await openNewEditorial(editor, 'pages')
  await basics(editor, reuseTitle, `reuso-${stamp}`, 'pt')
  await chooseOption(editor, '#template', derivedTitle)
  await editor.getByRole('button', { name: 'Activar Encabezado 1', exact: true }).click()
  await editor.getByRole('button', { name: 'Activar Preguntas frecuentes 1', exact: true }).click()
  await editor.locator('[id="sections.0.text"]').fill('Título PT')
  await editor.getByRole('button', { name: 'Añadir Preguntas', exact: true }).click()
  await editor.locator('[id="sections.1.items.0.question"]').fill('Pergunta PT?')
  await editor.locator('[id="sections.1.items.0.answer"]').fill('Resposta PT')
  await expect(editor.locator('#composition-add-type')).toHaveCount(0)
  await save(editor)
  await govern(editor, reviewer, publisher, reuseTitle)
  const reused = await v2(admin, 'illapa-pt', `reuso-${stamp}`)
  expect(types(reused)).toEqual(['heading', 'faq'])
  expect(reused.composition.template?.mode).toBe('fixed')
  expect(JSON.stringify(reused)).toContain('Pergunta PT?')
  expect(JSON.stringify(reused)).not.toContain('Free question EN?')
  const source = await v2(admin, 'illapa-en', `libre-${stamp}`)
  expect(source.composition.template).toBeNull()
  expect(JSON.stringify(source)).toContain('Free question EN?')
})
