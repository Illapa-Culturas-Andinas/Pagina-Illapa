/** TER-42 typed panel: real browser, REST and PostgreSQL.
 *
 * Needs a disposable database whose administrator is known. The defaults are the
 * content-integration fixtures; elsewhere set CMS_TEST_ADMIN_EMAIL and
 * CMS_TEST_ADMIN_PASSWORD. Every site, user and record it creates is synthetic.
 */
import { expect as baseExpect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { selectSite, waitForAdminShell } from './editorial-context'

// Every change to a native form makes a server round trip before it settles.
const expect = baseExpect.configure({ timeout: 20000 })
const adminEmail = process.env.CMS_TEST_ADMIN_EMAIL ?? 'ter10-admin@example.test'
const adminPassword = process.env.CMS_TEST_ADMIN_PASSWORD ?? 'ter10-disposable-editorial-password'
const password = 'ter42-panel-disposable-password'
const stamp = Date.now().toString(36)
const siteA = { siteId: `decl-a-${stamp}`, name: `Panel A ${stamp}` }
const siteB = { siteId: `decl-b-${stamp}`, name: `Panel B ${stamp}` }
// Markup in an operator-controlled label must stay inert text everywhere.
const typeLabel = 'Guide <img src=x onerror=window.__declXss=1>'
const definitions = '/api/declarative-definitions'
const entries = '/api/declarative-entries'

type Actor = { email: string; id: number; token: string }
type Entry = { id: number; definition: number; revision: number; values: Record<string, unknown> }
type Definition = { id: number; version: number; label: string; attributes: Record<string, unknown>[] }

let api: APIRequestContext
let admin: Actor, editor: Actor, reviewer: Actor, foreign: Actor, outsider: Actor
let a: number, b: number, editorGrant: number
let v1: number, entryID: number

const auth = (actor: Actor) => ({ authorization: 'JWT ' + actor.token })
async function created<T = { id: number }>(path: string, data: unknown, actor = admin): Promise<T> {
  const response = await api.post(path, { headers: auth(actor), data })
  expect(response.status(), await response.text()).toBe(201)
  return ((await response.json()) as { doc: T }).doc
}
async function signIn(email: string, secret: string): Promise<Actor> {
  const response = await api.post('/api/users/login', { data: { email, password: secret } })
  expect(response.status(), 'login ' + email).toBe(200)
  const body = await response.json() as { token: string; user: { id: number } }
  return { email, id: body.user.id, token: body.token }
}
async function stored(id: number, actor = editor): Promise<Entry> {
  const response = await api.get(`${entries}/${id}?depth=0`, { headers: auth(actor) })
  expect(response.status()).toBe(200)
  return await response.json() as Entry
}
async function versions(key: string): Promise<Definition[]> {
  const response = await api.get(`${definitions}?where[site][equals]=${a}&where[key][equals]=${key}&sort=version&depth=0`, { headers: auth(admin) })
  expect(response.status()).toBe(200)
  return ((await response.json()) as { docs: Definition[] }).docs
}

// Array rows render their fields lazily once near the viewport and can mount
// collapsed while the form is busy; bring them into view and expand them.
async function expandRows(page: Page) {
  await page.getByRole('button', { name: 'Añadir Campo', exact: true }).scrollIntoViewIfNeeded().catch(() => undefined)
  const expand = page.getByRole('button', { name: 'Mostrar Todo', exact: true })
  if (await expand.isVisible().catch(() => false)) await expand.click()
}

async function panel(browser: Browser, actor: Actor, path: string): Promise<Page> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(actor.email)
  await page.locator('input[name="password"]').fill(actor === admin ? adminPassword : password)
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await waitForAdminShell(page)
  // The definition catalogue follows the active site: select it as a user would.
  if (actor !== foreign) await selectSite(page, siteA.siteId)
  else await selectSite(page, siteB.siteId)
  await page.goto(path)
  return page
}
const save = (page: Page) => page.getByRole('button', { name: 'Guardar', exact: true })
const toast = (page: Page, text: RegExp | string) => page.locator('[data-sonner-toast]').filter({ hasText: text }).first()
const choice = (version: number, currency: string, label = typeLabel) => `${siteA.name} (${siteA.siteId}) — ${label} · guide · v${version} ${currency}`

test.describe.configure({ mode: 'serial', timeout: 300000 })

test.beforeAll(async ({ playwright, baseURL }) => {
  api = await playwright.request.newContext({ baseURL })
  admin = await signIn(adminEmail, adminPassword)
  const member = async (name: string) => {
    const email = `ter42-panel-${name}-${stamp}@example.test`
    await created('/api/users', { email, password, role: 'member' })
    return signIn(email, password)
  }
  editor = await member('editor'); reviewer = await member('reviewer'); foreign = await member('foreign'); outsider = await member('outsider')
  const site = async (value: { siteId: string; name: string }) => (await created('/api/sites', { ...value, primaryLocale: 'en', market: 'global', status: 'draft' })).id
  a = await site(siteA); b = await site(siteB)
  const grant = async (actor: Actor, target: number, role: string) => (await created('/api/site-memberships', { user: actor.id, site: target, role })).id
  editorGrant = await grant(editor, a, 'editor')
  await grant(reviewer, a, 'reviewer')
  await grant(foreign, b, 'editor')
})
test.afterAll(async () => { await api?.dispose() })

test('administrator defines a version with the six field types', async ({ browser }) => {
  const page = await panel(browser, admin, '/admin/collections/declarative-definitions/create')
  try {
    await page.locator('#declarative-definition-site').selectOption({ label: `${siteA.name} (${siteA.siteId}) · borrador` })
    await page.locator('#field-key').fill('guide')
    await page.locator('#field-label').fill(typeLabel)
    await expect(page.locator('#declarative-definition-version')).toHaveValue('1')
    await expect(page.getByText('No hay versiones guardadas con esta clave. La primera es v1.')).toBeVisible()

    const fields = [
      ['title', 'Title', 'text'], ['notes', 'Notes', 'textarea'], ['days', 'Days', 'integer'],
      ['featured', 'Featured', 'boolean'], ['since', 'Since', 'date'], ['level', 'Level', 'select'],
    ]
    const row = (index: number, name: string) => page.locator(`#field-attributes__${index}__${name}`)
    for (const [index, [key, label, type]] of fields.entries()) {
      await page.getByRole('button', { name: 'Añadir Campo', exact: true }).click()
      await expandRows(page)
      // Server-evaluated conditions rebuild the form state per change; under load a
      // new row can shimmer well past the default action timeout before it mounts.
      await row(index, 'key').waitFor({ state: 'visible', timeout: 60000 })
      await row(index, 'key').fill(key)
      await row(index, 'label').fill(label)
      await row(index, 'type').selectOption(type)
    }
    await row(0, 'required').check()
    await row(0, 'maxLength').fill('40')
    await row(2, 'min').fill('1')
    await row(2, 'max').fill('30')
    // A constraint typed for one type must not survive a change of type.
    await row(3, 'type').selectOption('text')
    await row(3, 'maxLength').fill('7')
    await row(3, 'type').selectOption('boolean')
    await expect(row(3, 'maxLength')).toBeHidden()
    await row(5, 'options').fill('easy\neasy')
    await expect(page.getByText(/^Campo 6: indique de 1 a 50 opciones distintas/)).toBeVisible()
    await row(5, 'options').fill('easy\nhard')
    await expect(page.getByText('Sin problemas detectados. El servidor volverá a validar al guardar.')).toBeVisible()
    const preview = page.getByRole('group', { name: 'Así se editará un registro (sin datos)' })
    await expect(preview.getByLabel('Level')).toBeDisabled()
    await expect(preview.locator('#declarative-preview-since')).toHaveAttribute('type', 'date')

    await save(page).click()
    await page.waitForURL(/\/declarative-definitions\/\d+$/)
    const [saved, ...rest] = await versions('guide')
    expect(rest).toHaveLength(0)
    v1 = saved.id
    expect(saved.version).toBe(1)
    expect(saved.label).toBe(typeLabel)
    expect(saved.attributes.map(item => [item.key, item.type, item.required, item.maxLength ?? null, item.min ?? null, item.max ?? null, item.options ?? null])).toEqual([
      ['title', 'text', true, 40, null, null, null], ['notes', 'textarea', false, 2000, null, null, null],
      ['days', 'integer', false, null, 1, 30, null], ['featured', 'boolean', false, null, null, null, null],
      ['since', 'date', false, null, null, null, null], ['level', 'select', false, null, null, null, 'easy\nhard'],
    ])
    // The stored version is immutable in the panel too.
    await expect(page.locator('#declarative-definition-version')).toHaveAttribute('readonly', '')
    await expect(page.locator('#field-attributes__0__type')).toBeDisabled()
    await expect(page.locator('#declarative-definition-site')).toContainText(siteA.name)

    await page.goto('/admin/collections/declarative-definitions')
    await expect(page.getByRole('cell', { name: `${siteA.name} (${siteA.siteId}) · borrador` }).first()).toBeVisible()
    await expect(page.locator('img[src="x"]')).toHaveCount(0)
    expect(await page.evaluate(() => Reflect.get(window, '__declXss'))).toBeUndefined()
  } finally { await page.context().close() }
})

test('editor creates and re-saves a record through typed controls; the server stays authoritative', async ({ browser }) => {
  const page = await panel(browser, editor, '/admin/collections/declarative-entries/create')
  try {
    const type = page.locator('#declarative-definition')
    await type.selectOption({ label: choice(1, '(última)') })
    await expect(page.locator('#declarative-entry-site')).toHaveText(`${siteA.name} (${siteA.siteId}) · borrador`)
    const field = (key: string) => page.locator(`#declarative-value-${key}`)
    await expect(field('title')).toHaveAttribute('aria-required', 'true')
    await field('title').fill('Sample title')
    await field('notes').fill('first line\nsecond line')
    await field('days').fill('abc')
    await expect(page.getByText('Escriba un número entero entre 1 y 30.')).toBeVisible()
    await expect(field('days')).toHaveAttribute('aria-invalid', 'true')
    await expect(field('days')).toHaveAttribute('aria-describedby', /declarative-value-days-error/)
    await field('days').fill('5')
    await expect(page.getByText('Escriba un número entero entre 1 y 30.')).toBeHidden()
    await field('featured').selectOption({ label: 'No' })
    await field('since').fill('2026-02-28')
    await field('level').selectOption({ label: 'hard' })
    await expect(page.getByText('Valores listos para guardar. El servidor volverá a validarlos.')).toBeVisible()
    await save(page).click()
    await page.waitForURL(/\/declarative-entries\/\d+$/)
    entryID = Number(new URL(page.url()).pathname.split('/').pop())
    const first = await stored(entryID)
    expect(first.revision).toBe(1)
    expect(first.definition).toBe(v1)
    expect(first.values).toEqual({ title: 'Sample title', notes: 'first line\nsecond line', days: 5, featured: false, since: '2026-02-28', level: 'hard' })

    // A second save in the same form carries the revision returned by the first.
    await expect(page.locator('#field-revision')).toHaveValue('1')
    await field('title').fill('Second title')
    await field('notes').fill('')
    await field('featured').selectOption({ label: 'Sin valor' })
    await save(page).click()
    await expect(page.locator('#field-revision')).toHaveValue('2')
    expect((await stored(entryID)).values).toEqual({ title: 'Second title', days: 5, since: '2026-02-28', level: 'hard' })

    // The browser warns, but only the server decides: invalid input is sent as typed and refused.
    await field('days').fill('31')
    await expect(page.getByText(/Pendiente de corregir: 1/)).toBeVisible()
    await save(page).click()
    await expect(toast(page, /values\.days: integer from 1 to 30 required/)).toBeVisible()
    await expect(field('days')).toHaveValue('31')
    expect((await stored(entryID)).revision).toBe(2)

    // A half typed date is refused instead of silently removing the stored one.
    await field('days').fill('6')
    await field('since').focus()
    await field('since').press('Delete')
    await expect(page.getByText('Indique una fecha real y completa (AAAA-MM-DD).')).toBeVisible()
    await save(page).click()
    await expect(toast(page, /values\.since: calendar date/)).toBeVisible()
    expect((await stored(entryID)).values.since).toBe('2026-02-28')
    await page.getByRole('button', { name: 'Vaciar Since', exact: true }).click()
    await expect(field('since')).toBeFocused()
    await save(page).click()
    await expect(page.locator('#field-revision')).toHaveValue('3')
    expect((await stored(entryID)).values).toEqual({ title: 'Second title', days: 6, level: 'hard' })

    // Typing into an empty date reports no value; it is flagged, and clearing resets the control itself.
    await field('since').focus()
    await field('since').press('1')
    await expect(page.getByText('Indique una fecha real y completa (AAAA-MM-DD).')).toBeVisible()
    await page.getByRole('button', { name: 'Vaciar Since', exact: true }).click()
    await expect(field('since')).toBeFocused()
    await expect(page.getByText('Valores listos para guardar. El servidor volverá a validarlos.')).toBeVisible()
    expect(await field('since').evaluate(element => (element as HTMLInputElement).validity.badInput)).toBe(false)
  } finally { await page.context().close() }
})

test('a concurrent revision is rejected and the form keeps the unsaved input', async ({ browser }) => {
  const page = await panel(browser, editor, `/admin/collections/declarative-entries/${entryID}`)
  try {
    const title = page.locator('#declarative-value-title')
    await expect(title).toHaveValue('Second title')
    // The first change triggers the panel's own stale-document check; let it pass.
    const checked = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/admin/'))
    await title.fill('Local draft')
    await checked
    const outside = await api.patch(`${entries}/${entryID}`, { headers: auth(editor), data: { revision: 3, values: { title: 'Saved elsewhere' } } })
    expect(outside.status(), await outside.text()).toBe(200)
    await save(page).click()
    await expect(toast(page, 'Stale or missing revision')).toBeVisible()
    await expect(title).toHaveValue('Local draft')
    expect(await stored(entryID)).toMatchObject({ revision: 4, values: { title: 'Saved elsewhere' } })
  } finally { await page.context().close() }
})

test('a new version is copied, never silently renumbered, and adopted explicitly per record', async ({ browser }) => {
  const adminPage = await panel(browser, admin, '/admin/collections/declarative-definitions/create')
  const open = async (page: Page) => {
    await page.locator('#declarative-definition-site').selectOption(String(a))
    await page.locator('#field-key').fill('guide')
  }
  try {
    await open(adminPage)
    await expect(adminPage.locator('#declarative-definition-version')).toHaveValue('2')
    await adminPage.getByRole('button', { name: 'Copiar campos de v1', exact: true }).click()
    await expandRows(adminPage)
    await adminPage.locator('#field-attributes__5__key').waitFor({ state: 'visible', timeout: 60000 })
    await expect(adminPage.locator('#field-label')).toHaveValue(typeLabel)
    await expect(adminPage.locator('#field-attributes__5__options')).toHaveValue('easy\nhard')
    await expect(adminPage.locator('#field-attributes__2__max')).toHaveValue('30')
    // Replacing again must not duplicate rows.
    await adminPage.getByRole('button', { name: 'Reemplazar campos con los de v1', exact: true }).click()
    await expandRows(adminPage)
    await adminPage.locator('#field-attributes__5__key').waitFor({ state: 'visible', timeout: 60000 })
    await expect(adminPage.locator('#field-attributes__5__key')).toHaveValue('level')
    await expect(adminPage.locator('#field-attributes__6__key')).toHaveCount(0)
    await adminPage.locator('#field-attributes__1__key').fill('summary')
    await adminPage.locator('#field-attributes__1__label').fill('Summary')
    await adminPage.locator('#field-attributes__1__required').check()
    await save(adminPage).click()
    await adminPage.waitForURL(/\/declarative-definitions\/\d+$/)
    const second = (await versions('guide'))[1]
    expect(second.attributes.map(item => item.key)).toEqual(['title', 'summary', 'days', 'featured', 'since', 'level'])

    // Another administrator action creates v3 while this form still states v3.
    await adminPage.goto('/admin/collections/declarative-definitions/create')
    await open(adminPage)
    await expect(adminPage.locator('#declarative-definition-version')).toHaveValue('3')
    await adminPage.getByRole('button', { name: 'Copiar campos de v2', exact: true }).click()
    await expandRows(adminPage)
    await adminPage.locator('#field-attributes__5__key').waitFor({ state: 'visible', timeout: 60000 })
    await expect(adminPage.locator('#field-attributes__5__key')).toHaveValue('level')
    const attributes = second.attributes.map(item => Object.fromEntries(Object.entries(item).filter(([name]) => name !== 'id')))
    await created(definitions, { site: a, key: 'guide', version: 3, label: typeLabel, attributes })
    await save(adminPage).click()
    await expect(toast(adminPage, 'the next version of this type is 4')).toBeVisible()
    await expect(adminPage.locator('#declarative-definition-version')).toHaveValue('3')
    expect(await versions('guide')).toHaveLength(3)
    // Only an explicit new lookup moves the form forward, copy action included.
    await adminPage.getByRole('button', { name: 'Volver a consultar la versión', exact: true }).click()
    await expect(adminPage.locator('#declarative-definition-version')).toHaveValue('4')
    await expect(adminPage.getByRole('button', { name: 'Reemplazar campos con los de v3', exact: true })).toBeVisible()
  } finally { await adminPage.context().close() }
  const latest = (await versions('guide'))[2].id

  const page = await panel(browser, editor, `/admin/collections/declarative-entries/${entryID}`)
  try {
    const type = page.locator('#declarative-definition')
    await expect(type).toHaveValue(String(v1))
    await expect(type.locator('option')).toHaveText(['Seleccione un tipo', choice(1, '(superada; última v3)'), choice(3, '(última)')])
    // Give the pinned record a value that v3 no longer declares.
    await page.locator('#declarative-value-notes').fill('Only in v1')
    await save(page).click()
    await expect(page.locator('#field-revision')).toHaveValue('5')
    await type.selectOption(String(latest))
    await expect(page.getByText('Al guardar, el registro pasará de v1 a v3', { exact: false })).toBeVisible()
    const orphans = page.getByRole('group', { name: 'Valores sin campo en esta versión' })
    await expect(orphans).toContainText('Only in v1')
    await save(page).click()
    await expect(toast(page, /values: unknown property/)).toBeVisible()
    expect((await stored(entryID)).definition).toBe(v1)
    await orphans.getByRole('button', { name: 'Descartar notes', exact: true }).click()
    await expect(orphans).toBeHidden()
    await page.locator('#declarative-value-summary').fill('Required in v3')
    await save(page).click()
    await expect(page.locator('#field-revision')).toHaveValue('6')
    expect(await stored(entryID)).toMatchObject({ definition: latest, revision: 6, values: { title: 'Saved elsewhere', summary: 'Required in v3' } })
    await expect(type.locator('option')).toHaveText(['Seleccione un tipo', choice(3, '(última)')])

    await page.goto('/admin/collections/declarative-entries')
    await expect(page.getByRole('cell', { name: `${typeLabel} · guide · v3 (última)` })).toBeVisible()
    await expect(page.getByRole('cell', { name: `${siteA.name} (${siteA.siteId}) · borrador` })).toBeVisible()
    await expect(page.locator('img[src="x"]')).toHaveCount(0)
  } finally { await page.context().close() }
})

test('labels are scoped to current grants and a reviewer gets a read-only form', async ({ browser }) => {
  const catalog = `${definitions}/catalog`
  const anonymous = await api.get(catalog, { headers: { cookie: '' } })
  expect(anonymous.status()).toBe(403)
  expect((await api.get(catalog, { headers: auth(outsider) })).status()).toBe(403)
  expect((await api.get(catalog, { headers: { ...auth(editor), origin: 'https://untrusted.example' } })).status()).toBe(403)
  const scoped = await api.get(catalog, { headers: auth(foreign) })
  expect(scoped.status()).toBe(200)
  expect(scoped.headers()['cache-control']).toContain('no-store')
  expect(await scoped.json()).toEqual({
    sites: [expect.objectContaining({ id: b, ...siteB, status: 'draft', roles: ['editor'] })],
    types: [], truncated: false,
  })
  const mine = await (await api.get(catalog, { headers: auth(reviewer) })).text()
  expect(mine).toContain(siteA.siteId)
  expect(mine).not.toContain(siteB.siteId)
  expect(mine).not.toContain('Required in v3')

  const page = await panel(browser, reviewer, `/admin/collections/declarative-entries/${entryID}`)
  try {
    await expect(page.locator('#declarative-value-title')).toHaveValue('Saved elsewhere')
    await expect(page.locator('#declarative-value-title')).toBeDisabled()
    await expect(page.locator('#declarative-definition')).toBeDisabled()
    await expect(save(page)).toHaveCount(0)
  } finally { await page.context().close() }
})

test('revoking the editor grant stops an already open form', async ({ browser }) => {
  const page = await panel(browser, editor, `/admin/collections/declarative-entries/${entryID}`)
  try {
    const title = page.locator('#declarative-value-title')
    await expect(title).toHaveValue('Saved elsewhere')
    const checked = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/admin/'))
    await title.fill('After revocation')
    await checked
    expect((await api.delete(`/api/site-memberships/${editorGrant}`, { headers: auth(admin) })).status()).toBe(200)
    const refused = page.waitForResponse(response => response.request().method() === 'PATCH' && response.url().includes(`${entries}/${entryID}`))
    await save(page).click()
    expect((await refused).status()).toBe(403)
    await expect(toast(page, 'Recurso editorial no disponible.')).toBeVisible()
    expect(await stored(entryID, reviewer)).toMatchObject({ revision: 6, values: { title: 'Saved elsewhere' } })
    expect((await api.get(`${definitions}/catalog`, { headers: auth(editor) })).status()).toBe(403)
  } finally { await page.context().close() }
})
