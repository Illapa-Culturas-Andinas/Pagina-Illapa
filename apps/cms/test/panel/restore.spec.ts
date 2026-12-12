import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { selectSite, waitForAdminShell } from './editorial-context'

/** HU-07 (RF-22) · Restaurar una versión publicada desde «Historial y
 * dependencias», en el navegador real contra el CMS como illapa_app y el
 * fixture desechable unificado (UNIFIED_E2E=1): lista de publicaciones,
 * bloqueo con cambios sin guardar, confirmación accesible, borrador nuevo con
 * el contenido de la publicación elegida, entrada en el historial y público
 * intacto hasta publicar. */
test.skip(process.env.UNIFIED_E2E !== '1', 'Requiere el fixture desechable unificado (UNIFIED_E2E=1)')
test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1280, height: 1100 } })

const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const origin = new URL(process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3001').origin
const ref = Date.now().toString(36)
const slug = `restaurar-${ref}`
const titles = { one: `Restaurar uno ${ref}`, two: `Restaurar dos ${ref}`, three: `Restaurar tres ${ref}` }
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
type Doc = { id: string; version: string }
let context: BrowserContext, page: Page
let first: Doc, second: Doc, draft: Doc, pathname = ''

async function command(data: object) {
  const response = await page.request.post('/api/pages/editorial', { data, headers: { Origin: origin } })
  expect(response.status(), await response.text()).toBe(200)
  return response.json() as Promise<Doc>
}
const step = (action: string, doc: Doc, content?: object) => ({ action, id: doc.id, expectedVersion: doc.version, ...(content ? { content } : {}) })
async function ready() {
  await waitForAdminShell(page)
  await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-ready', 'true')
}
const section = (title: string) => page.getByRole('navigation', { name: 'Secciones editoriales' }).getByRole('button', { name: title, exact: true }).click()
const publicTitle = async () => {
  const response = await page.request.get(`/public/v2/page?siteId=illapa-es&pathname=${encodeURIComponent(pathname)}`)
  expect(response.status()).toBe(200)
  return (await response.json() as { title: string }).title
}

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({ viewport: { width: 1280, height: 1100 } })
  expect((await context.request.post('/api/users/login', { data: { email: `${prefix}-admin@example.test`, password } })).status()).toBe(200)
  page = await context.newPage()
  await page.goto('/admin')
  await selectSite(page, 'illapa-es')
  // Dos publicaciones y un borrador posterior.
  const created = await command({ action: 'create', siteId: 'illapa-es', content: { title: titles.one, slug, summary: 'Resumen uno', body: rich('Cuerpo uno'),
    seo: { title: titles.one, description: 'Descripción uno', indexIntent: 'noindex' } } })
  first = await command(step('publish-direct', created))
  second = await command(step('publish-direct', await command(step('edit', first, { title: titles.two, summary: 'Resumen dos' }))))
  draft = await command(step('edit', second, { title: titles.three }))
  const workspace = await (await page.request.get(`/api/editorial/workspace?siteId=illapa-es&collection=pages&page=1&id=${draft.id}`)).json() as { resources: { document_id: string; published_pathname: string | null }[] }
  pathname = workspace.resources.find(resource => String(resource.document_id) === draft.id)?.published_pathname ?? ''
  expect(pathname).toContain(slug)
})
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) {
    const path = info.outputPath('restore-failure.png')
    await page.screenshot({ path, fullPage: true }).then(() => info.attach('failure', { path, contentType: 'image/png' })).catch(() => {})
  }
})
test.afterAll(async () => { await context.close() })

test('HU-07 · el historial lista las publicaciones y restaura una como borrador, sin tocar lo público', async ({}, info) => {
  await page.goto(`/admin/editorial?modulo=paginas&id=${draft.id}`)
  await ready()
  await expect(page.locator('[id="title"]')).toHaveValue(titles.three)
  await section('Historial y dependencias')
  const versions = page.getByTestId('published-versions')
  await expect(versions.getByRole('heading', { name: 'Versiones publicadas (2)' })).toBeVisible()
  const items = versions.getByRole('listitem')
  await expect(items).toHaveCount(2)
  await expect(items.nth(0)).toContainText(`Versión ${second.version}`)
  await expect(items.nth(0)).toContainText('publicación directa')
  await expect(items.nth(0)).toContainText(`${prefix}-admin@example.test`)
  await expect(items.nth(1)).toContainText(`Versión ${first.version}`)
  const button = versions.getByRole('button', { name: `Restaurar como borrador la versión ${first.version}`, exact: true })
  await expect(button).not.toHaveAttribute('aria-disabled', 'true')
  const dialog = page.getByTestId('restore-dialog')

  // Con cambios sin guardar no se restaura: el botón lo explica y no abre nada.
  await section('Información general')
  await page.locator('[id="title"]').fill(`${titles.three} sin guardar`)
  await section('Historial y dependencias')
  await expect(button).toHaveAttribute('aria-disabled', 'true')
  await expect(button).toHaveAccessibleDescription(/cambios sin guardar/)
  // Sigue siendo alcanzable con el teclado, pero no abre nada.
  await button.focus()
  await page.keyboard.press('Enter')
  await button.dispatchEvent('click')
  await expect(dialog).toHaveCount(0)
  await section('Información general')
  await page.locator('[id="title"]').fill(titles.three)
  await section('Historial y dependencias')
  await expect(button).not.toHaveAttribute('aria-disabled', 'true')

  // Confirmación: el foco entra en «Cancelar», Esc cierra sin restaurar y devuelve el foco.
  await button.click()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('heading', { name: `Restaurar la versión ${first.version} como borrador` })).toBeVisible()
  await expect(dialog).toContainText('La web no cambia hasta que el borrador se publique')
  await expect(dialog.getByRole('button', { name: 'Cancelar', exact: true })).toBeFocused()
  const shot = info.outputPath('hu07-confirmacion.png')
  await page.screenshot({ path: shot })
  await info.attach('hu07-confirmacion', { path: shot, contentType: 'image/png' })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(button).toBeFocused()
  await expect(page.locator('[id="title"]')).toHaveValue(titles.three)

  // Restaurar: borrador nuevo con el contenido de la primera publicación.
  await button.click()
  await dialog.getByRole('button', { name: 'Restaurar como borrador', exact: true }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible({ timeout: 30000 })
  await ready()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[id="title"]')).toHaveValue(titles.one)
  await expect(page.locator('[id="summary"]')).toHaveValue('Resumen uno')
  await expect(page.getByText('Estado: Borrador')).toBeVisible()
  const decisions = page.getByRole('heading', { name: 'Decisiones editoriales', exact: true }).locator('xpath=following-sibling::ul[1]').getByRole('listitem')
  await expect(decisions.first()).toContainText(`Restauración de la versión ${first.version}`)
  await expect(decisions.first()).toContainText(`${prefix}-admin@example.test`)
  await expect(versions.getByRole('listitem')).toHaveCount(2)
  const done = info.outputPath('hu07-historial.png')
  await page.screenshot({ path: done, fullPage: true })
  await info.attach('hu07-historial', { path: done, contentType: 'image/png' })
  // Lo público sigue siendo la segunda publicación hasta que el borrador se publique.
  expect(await publicTitle()).toBe(titles.two)
  await section('Publicación')
  await page.getByRole('button', { name: 'Publicar directamente', exact: true }).click()
  await expect(page.getByText(/Operación completada: published/)).toBeVisible({ timeout: 30000 })
  expect(await publicTitle()).toBe(titles.one)
  // La versión vigente no ofrece restaurarse sobre sí misma.
  await section('Historial y dependencias')
  await expect(versions.getByRole('listitem')).toHaveCount(3)
  await expect(versions.getByRole('listitem').nth(0)).toContainText('vigente')
  await expect(versions.getByRole('listitem').nth(0).getByRole('button')).toHaveCount(0)
})
