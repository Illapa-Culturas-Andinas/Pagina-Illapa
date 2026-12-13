/** TER-42 publication journey in the real panel: define a type with a public
 * field, expose it by an independent administrator, then edit, submit, review,
 * publish, withdraw and archive with separate accounts. Public reads go to the
 * running server. Needs the content-integration disposable database, where
 * `ter10-other` is in PUBLIC_READ_SITE_IDS; every user and record is synthetic.
 */
import { expect as baseExpect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { selectSite, waitForAdminShell } from './editorial-context'

const expect = baseExpect.configure({ timeout: 20000 })
const adminEmail = process.env.CMS_TEST_ADMIN_EMAIL ?? 'ter10-admin@example.test'
const adminPassword = process.env.CMS_TEST_ADMIN_PASSWORD ?? 'ter10-disposable-editorial-password'
const siteKey = process.env.CMS_TEST_PUBLIC_SITE_ID ?? 'ter10-other'
const password = 'ter42-publication-disposable-password'
const stamp = Date.now().toString(36)
const key = `notice-${stamp}`
type Actor = { email: string; id: number; token: string; secret: string }

let api: APIRequestContext
let admin: Actor, governor: Actor, editor: Actor, reviewer: Actor, publisher: Actor
let site: { id: number; name: string; status: string }
let definition: number, entry: number

const auth = (actor: Actor) => ({ authorization: 'JWT ' + actor.token })
async function signIn(email: string, secret: string): Promise<Actor> {
  const response = await api.post('/api/users/login', { data: { email, password: secret } })
  expect(response.status(), 'login ' + email).toBe(200)
  const body = await response.json() as { token: string; user: { id: number } }
  return { email, id: body.user.id, token: body.token, secret }
}
async function created(path: string, data: unknown, actor = admin) {
  const response = await api.post(path, { headers: auth(actor), data })
  expect(response.status(), await response.text()).toBe(201)
  return ((await response.json()) as { doc: { id: number } }).doc
}
async function panel(browser: Browser, actor: Actor, path: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(actor.email)
  await page.locator('input[name="password"]').fill(actor.secret)
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await waitForAdminShell(page)
  // The definition catalogue follows the active site: select it as a user would.
  await selectSite(page, siteKey)
  await page.goto(path)
  return page
}
const save = (page: Page) => page.getByRole('button', { name: 'Guardar', exact: true })
const toast = (page: Page, text: RegExp | string) => page.locator('[data-sonner-toast]').filter({ hasText: text }).first()
const workflow = (page: Page) => page.locator('#declarative-workflow')
const action = (page: Page, name: string) => workflow(page).getByRole('button', { name, exact: true })
// Leaving a document releases Payload's edit lock for the next account.
async function leave(page: Page) {
  await page.goto('/admin/collections/declarative-entries').catch(() => undefined)
  await page.context().close()
}
// The lock of a previous account may still be held while its unlock request
// lands. Members without edit rights act from the read-only view; an editor
// takes the document over. Both are the panel's own lock choices.
async function record(browser: Browser, actor: Actor, choice: 'Ver solo lectura' | 'Tomar el control') {
  const page = await panel(browser, actor, `/admin/collections/declarative-entries/${entry}`)
  await expect(page.locator('#declarative-workflow-state')).toBeVisible()
  const locked = page.locator('#document-locked')
  if (await locked.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)) {
    await locked.getByRole('button', { name: choice, exact: true }).click()
    await expect(locked).toBeHidden()
  }
  return page
}
const publicRecords = async () => api.get(`/public/v1/records?siteId=${siteKey}&type=${key}`)

test.describe.configure({ mode: 'serial', timeout: 300000 })

test.beforeAll(async ({ playwright, baseURL }) => {
  api = await playwright.request.newContext({ baseURL })
  admin = await signIn(adminEmail, adminPassword)
  const person = async (name: string, role = 'member') => {
    const email = `ter42-pub-${name}-${stamp}@example.test`
    await created('/api/users', { email, password, role })
    return signIn(email, password)
  }
  governor = await person('governor', 'administrator')
  editor = await person('editor'); reviewer = await person('reviewer'); publisher = await person('publisher')
  const found = await api.get(`/api/sites?where[siteId][equals]=${siteKey}&depth=0`, { headers: auth(admin) })
  site = ((await found.json()) as { docs: typeof site[] }).docs[0]
  expect(site, `site ${siteKey} from the content fixtures`).toBeTruthy()
  if (site.status !== 'active') expect((await api.patch(`/api/sites/${site.id}`, { headers: auth(admin), data: { status: 'active' } })).status()).toBe(200)
  for (const [actor, role] of [[editor, 'editor'], [reviewer, 'reviewer'], [publisher, 'publisher']] as const) {
    await created('/api/site-memberships', { user: actor.id, site: site.id, role })
  }
})
test.afterAll(async () => {
  if (site && site.status !== 'active') await api.patch(`/api/sites/${site.id}`, { headers: auth(admin), data: { status: site.status } })
  await api?.dispose()
})

test('an administrator defines a type whose fields are private unless marked public', async ({ browser }) => {
  const page = await panel(browser, admin, '/admin/collections/declarative-definitions/create')
  try {
    await page.locator('#declarative-definition-site').selectOption({ label: `${site.name} (${siteKey}) · activo` })
    await page.locator('#field-key').fill(key)
    await page.locator('#field-label').fill('Aviso público')
    await expect(page.locator('#declarative-definition-version')).toHaveValue('1')
    const row = (index: number, name: string) => page.locator(`#field-attributes__${index}__${name}`)
    // Array rows render their fields lazily once near the viewport and can mount
    // collapsed while the form is busy; bring them into view and expand them.
    const expandRows = async () => {
      await page.getByRole('button', { name: 'Añadir Campo', exact: true }).scrollIntoViewIfNeeded().catch(() => undefined)
      const expand = page.getByRole('button', { name: 'Mostrar Todo', exact: true })
      if (await expand.isVisible().catch(() => false)) await expand.click()
    }
    for (const [index, [fieldKey, label, type]] of [['headline', 'Titular', 'text'], ['supplier', 'Proveedor interno', 'textarea']].entries()) {
      await page.getByRole('button', { name: 'Añadir Campo', exact: true }).click()
      await expandRows()
      // Server-evaluated conditions rebuild the form state per change; under load a
      // new row can shimmer well past the default action timeout before it mounts.
      await row(index, 'key').waitFor({ state: 'visible', timeout: 60000 })
      await row(index, 'key').fill(fieldKey)
      await row(index, 'label').fill(label)
      await row(index, 'type').selectOption(type)
    }
    await row(0, 'required').check()
    await expect(row(1, 'isPublic')).not.toBeChecked()
    await row(0, 'isPublic').check()
    await expect(page.getByText(/Texto de una línea · máximo 200 caracteres · obligatorio · público si se expone y publica/)).toBeVisible()
    await expect(page.getByText(/Texto largo · máximo 2000 caracteres · opcional · privado/)).toBeVisible()
    await save(page).click()
    await page.waitForURL(/\/declarative-definitions\/\d+$/)
    definition = Number(new URL(page.url()).pathname.split('/').pop())
    const stored = await (await api.get(`/api/declarative-definitions/${definition}?depth=0`, { headers: auth(admin) })).json() as { attributes: { key: string; isPublic: boolean }[] }
    expect(stored.attributes.map(item => [item.key, item.isPublic])).toEqual([['headline', true], ['supplier', false]])
  } finally { await leave(page) }
})

test('the author of a version cannot expose it; an independent administrator can', async ({ browser }) => {
  const decide = async (actor: Actor, reason: string) => {
    const page = await panel(browser, actor, '/admin/collections/declarative-exposures/create')
    const option = page.locator('#declarative-exposure-definition option', { hasText: `${key} · v1 · públicos: headline` })
    await expect(option).toHaveCount(1)
    // The site's label arrives independently of the definitions; its prefix can
    // change while the immutable version id remains the same.
    await expect(option).toHaveAttribute('value', String(definition))
    await page.locator('#declarative-exposure-definition').selectOption(String(definition))
    await expect(page.locator('#declarative-exposure-definition')).toHaveValue(String(definition))
    await page.locator('#field-decision input').fill('Habilitar')
    await page.getByRole('option', { name: 'Habilitar lectura pública', exact: true }).click()
    await page.locator('#field-reason').fill(reason)
    await save(page).click()
    return page
  }
  const own = await decide(admin, 'Intento del autor')
  try { await expect(toast(own, 'Independent governance decision required')).toBeVisible() } finally { await own.context().close() }
  expect((await publicRecords()).status()).toBe(404)
  const page = await decide(governor, 'Revisado para el sitio público')
  try {
    await page.waitForURL(/\/declarative-exposures\/\d+$/)
    await expect(page.locator('#declarative-exposure-definition')).toContainText(`${key} · v1`)
  } finally { await leave(page) }
  const response = await publicRecords()
  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toBe('private, no-store, max-age=0')
  expect(response.headers()['x-robots-tag']).toBe('noindex, nofollow')
  expect((await response.json()).items).toEqual([])
})

test('editor, reviewer and publisher move one exact revision to the public read', async ({ browser }) => {
  const page = await panel(browser, editor, '/admin/collections/declarative-entries/create')
  try {
    await page.locator('#declarative-definition').selectOption({ label: `${site.name} (${siteKey}) — Aviso público · ${key} · v1 (última)` })
    await expect(workflow(page)).toContainText('Guarde el registro para iniciar su flujo editorial')
    await page.locator('#declarative-value-headline').fill('Ruta abierta')
    await page.locator('#declarative-value-supplier').fill('Margen privado del proveedor')
    await save(page).click()
    await page.waitForURL(/\/declarative-entries\/\d+$/)
    entry = Number(new URL(page.url()).pathname.split('/').pop())
    await expect(page.locator('#declarative-workflow-state')).toHaveText('Borrador · revisión 1')
    await expect(page.locator('#declarative-workflow-public')).toHaveText('No publicado: privado')
    await expect(action(page, 'Aprobar')).toHaveCount(0)
    // Unsaved edits block the workflow: it always acts on the saved revision.
    await page.locator('#declarative-value-headline').fill('Cambio sin guardar')
    await expect(action(page, 'Enviar a revisión')).toBeDisabled()
    await expect(workflow(page)).toContainText('Hay cambios sin guardar')
    await page.locator('#declarative-value-headline').fill('Ruta abierta')
    await save(page).click()
    await expect(page.locator('#declarative-workflow-state')).toHaveText('Borrador · revisión 2')
    await action(page, 'Enviar a revisión').click()
    await expect(page.locator('#declarative-workflow-state')).toHaveText('En revisión · revisión 2')
    await expect(workflow(page).getByRole('status')).toHaveText('Acción registrada: Enviar a revisión.')
    await expect(action(page, 'Publicar')).toHaveCount(0)
    // Close without leaving: the editor keeps the document lock, so the next
    // accounts must work from the read-only view.
  } finally { await page.context().close() }

  const review = await record(browser, reviewer, 'Ver solo lectura')
  try {
    await expect(review.locator('#document-locked')).toBeHidden()
    await expect(review.locator('#declarative-workflow-state')).toHaveText('En revisión · revisión 2')
    await expect(action(review, 'Enviar a revisión')).toHaveCount(0)
    await expect(save(review)).toHaveCount(0)
    await action(review, 'Aprobar').click()
    await expect(review.locator('#declarative-workflow-state')).toHaveText('Aprobado · revisión 2')
  } finally { await leave(review) }

  // A command sent by a role the account lacks is refused by the server, not just hidden.
  const forged = await api.post('/api/declarative-entries/workflow', { headers: auth(editor), data: { action: 'publish', id: entry, expectedRevision: 2 } })
  expect(forged.status()).toBe(403)

  const publish = await record(browser, publisher, 'Ver solo lectura')
  try {
    await action(publish, 'Publicar').click()
    await expect(publish.locator('#declarative-workflow-state')).toHaveText('Publicado · revisión 2')
    await expect(publish.locator('#declarative-workflow-public')).toHaveText('Visible: revisión 2 publicada')
    await publish.locator('#declarative-workflow summary').click()
    const events = publish.locator('#declarative-workflow li')
    await expect(events).toHaveCount(5)
    await expect(events.first()).toContainText('Publicar · revisión 2 · usted')
    await expect(events.last()).toContainText(`Creación · revisión 1 · usuario #${editor.id}`)
  } finally { await leave(publish) }

  const response = await publicRecords()
  expect(response.status()).toBe(200)
  const text = await response.text()
  expect(JSON.parse(text).items).toEqual([{ id: String(entry), typeVersion: 1, fields: [{ key: 'headline', label: 'Titular', type: 'text', value: 'Ruta abierta' }] }])
  expect(text).not.toContain('Margen privado')
})

test('the publisher withdraws and archives with an explicit confirmation', async ({ browser }) => {
  const page = await record(browser, publisher, 'Ver solo lectura')
  try {
    await action(page, 'Retirar de la lectura pública').click()
    await expect(action(page, 'Confirmar: Retirar de la lectura pública')).toBeVisible()
    await action(page, 'Cancelar').click()
    expect((await api.get(`/public/v1/record?siteId=${siteKey}&type=${key}&id=${entry}`)).status()).toBe(200)
    await action(page, 'Retirar de la lectura pública').click()
    await action(page, 'Confirmar: Retirar de la lectura pública').click()
    await expect(page.locator('#declarative-workflow-state')).toHaveText('Borrador · revisión 2')
    await expect(page.locator('#declarative-workflow-public')).toHaveText('No publicado: privado')
    expect((await api.get(`/public/v1/record?siteId=${siteKey}&type=${key}&id=${entry}`)).status()).toBe(404)
    await action(page, 'Archivar').click()
    await action(page, 'Confirmar: Archivar').click()
    await expect(page.locator('#declarative-workflow-state')).toHaveText('Archivado · revisión 2')
    await expect(workflow(page)).toContainText('No hay acciones disponibles para su cuenta en este estado.')
  } finally { await leave(page) }
  const edit = await record(browser, editor, 'Tomar el control')
  try {
    await edit.locator('#declarative-value-headline').fill('Después de archivar')
    await save(edit).click()
    await expect(toast(edit, 'Archived records are frozen')).toBeVisible()
  } finally { await leave(edit) }
  expect((await publicRecords()).status()).toBe(200)
  expect((await (await publicRecords()).json()).items).toEqual([])
})
