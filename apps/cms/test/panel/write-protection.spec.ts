import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { openNewEditorial, selectSite, waitForAdminShell } from './editorial-context'

/** H1/H2 de la auditoría externa del PR #29. Una escritura en curso (BUSY) no se
 * puede abandonar ni confirmando; una reconciliación del sitio activo nunca
 * recarga sobre trabajo local (DIRTY/BUSY). Las escrituras se retienen de
 * forma determinista con interceptación (`route`) y se liberan por evento: no
 * hay `sleep`, ampliación de tiempos ni reintentos. */
test.skip(process.env.UNIFIED_E2E !== '1', 'Requires the disposable unified fixture')
const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const origin = new URL(process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3001').origin
const stamp = Date.now().toString(36)
const selector = (page: Page) => page.locator('[data-testid="site-selector"]:visible').first()
const header = (page: Page) => page.locator('[data-testid="admin-site-context"]:visible').first()
const sentinel = (page: Page) => page.evaluate(() => (window as unknown as { __sentinel?: string }).__sentinel ?? 'reloaded')
const arm = (page: Page) => page.evaluate(() => { (window as unknown as { __sentinel?: string }).__sentinel = 'alive' })

async function authenticate(context: BrowserContext, role = 'admin') {
  const response = await context.request.post('/api/users/login', { data: { email: `${prefix}-${role}@example.test`, password } })
  expect(response.status()).toBe(200)
  await context.clearCookies({ name: 'illapa-active-site' })
}
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}
/** Takes the same Web Lock as the provider from a page that mounts no provider. */
async function holdSiteLock(context: BrowserContext) {
  const holder = await context.newPage()
  await holder.goto('/api/users/me')
  await holder.evaluate(() => new Promise<void>(granted => {
    void navigator.locks.request('illapa-active-site', () => new Promise<void>(release => {
      (window as unknown as { __release: () => void }).__release = release; granted()
    }))
  }))
  return {
    waiting: () => expect.poll(() => holder.evaluate(async () =>
      ((await navigator.locks.query()).pending ?? []).filter(lock => lock.name === 'illapa-active-site').length)).toBe(1),
    release: () => holder.evaluate(() => (window as unknown as { __release: () => void }).__release()),
  }
}
async function activate(context: BrowserContext, siteId: string) {
  const { actor } = await (await context.request.get('/api/editorial/active-site')).json() as { actor: string }
  expect((await context.request.post('/api/editorial/active-site', { data: { siteId, expectedActor: actor }, headers: { origin } })).status()).toBe(200)
}
/** Reads through the API as the person would: the server scopes the listing to the active site. */
async function pagesWithTitle(context: BrowserContext, siteId: string, title: string) {
  await activate(context, siteId)
  const response = await context.request.get(`/api/editorial/workspace?${new URLSearchParams({ siteId, collection: 'pages', mode: 'list', pagina: '1', q: title })}`)
  expect(response.status()).toBe(200)
  return ((await response.json()).list.rows as { id: string; title: string }[]).filter(row => row.title === title)
}

test('H1 · una escritura retenida bloquea cambio de sitio, sidebar, atrás, actualizar contexto y reintento hasta concluir', async ({ context, page }) => {
  const title = `Escritura retenida ${stamp}`
  await authenticate(context)
  // Aunque la persona acepte cualquier diálogo, una escritura en curso no debe ofrecer salida.
  const dialogs: string[] = []
  page.on('dialog', dialog => { dialogs.push(dialog.message()); void dialog.accept() })
  const writes: unknown[] = [], switches: unknown[] = [], reads: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (request.method() === 'POST' && url.pathname === '/api/pages/editorial') writes.push(request.postDataJSON())
    if (request.method() === 'POST' && url.pathname === '/api/editorial/active-site' && request.postDataJSON()?.siteId) switches.push(request.postDataJSON())
    if (request.method() === 'GET' && url.pathname === '/api/editorial/active-site') reads.push(request.url())
  })
  await page.goto('/admin')
  await selectSite(page, 'illapa-es')
  await openNewEditorial(page, 'pages')
  const field = page.locator('[id="title"]')
  await field.fill(title)
  await arm(page)
  const formUrl = page.url()

  switches.length = 0 // sólo cuentan las selecciones posteriores a la preparación
  const started = deferred(), release = deferred()
  let committed: { id: string; version: string; state: string } | null = null
  await page.route('**/api/pages/editorial', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    const response = await route.fetch() // el servidor ya escribió; la respuesta se retiene
    committed = await response.json()
    started.resolve()
    await release.promise
    await route.fulfill({ response })
  })
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await started.promise
  expect(committed).not.toBeNull()

  // 1 · Cambio de sitio.
  await selector(page).selectOption('illapa-en')
  await expect(header(page).getByTestId('site-notice')).toContainText('guardado en curso')
  await expect(selector(page)).toHaveValue('illapa-es')
  expect(switches, 'no se dispara ninguna selección de sitio').toHaveLength(0)

  // 2 · Sidebar.
  const menu = page.getByRole('button', { name: 'Abrir Menú', exact: true })
  if (await menu.isVisible()) await menu.click()
  const modules = page.getByRole('navigation', { name: 'Módulos principales' })
  const pages = modules.getByRole('button', { name: 'Páginas', exact: true })
  if (await pages.getAttribute('aria-expanded') !== 'true') await pages.click()
  await modules.getByRole('link', { name: 'Todas las páginas', exact: true }).click()
  await expect(page).toHaveURL(formUrl)
  await expect(page.getByRole('dialog')).not.toBeVisible()
  const close = page.getByRole('button', { name: 'Cerrar Menú', exact: true })
  if (await close.isVisible()) await close.click()

  // 3 · Atrás del navegador.
  await page.goBack({ timeout: 2000 }).catch(error => expect(error.message).toMatch(/Timeout|ERR_ABORTED|interrupted/))
  await expect(page).toHaveURL(formUrl)
  await expect(page.getByRole('dialog')).not.toBeVisible()

  // 4 · Otra pestaña cambia el sitio: el contexto queda desactualizado sin recargar.
  const other = await context.newPage()
  await other.goto('/admin')
  await waitForAdminShell(other)
  await selectSite(other, 'illapa-en')
  await expect(header(page).getByTestId('site-stale')).toHaveAttribute('data-cause', 'other-tab')
  expect(await sentinel(page), 'la página no se recargó').toBe('alive')
  await header(page).getByRole('button', { name: 'Actualizar contexto', exact: true }).click()
  await expect(header(page).getByTestId('site-notice')).toContainText('guardado en curso')
  expect(await sentinel(page), 'actualizar contexto no recarga con una escritura en curso').toBe('alive')
  await expect(page).toHaveURL(formUrl)
  // La otra pestaña vuelve al sitio del formulario: el aviso persiste, pero el servidor ya concuerda con la escritura en curso.
  await selectSite(other, 'illapa-es')
  await expect(header(page).getByTestId('site-stale')).toBeVisible()

  // 5 · Reintentar la inicialización tras un fallo del contexto.
  let failing = true
  await page.route('**/api/editorial/active-site', async route => {
    if (failing && route.request().method() === 'GET') await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'Fallo simulado del contexto' }] }) })
    else await route.continue()
  })
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(header(page).getByRole('alert').filter({ hasText: 'Fallo simulado del contexto' })).toBeVisible()
  failing = false
  const before = reads.length
  await header(page).getByRole('button', { name: 'Reintentar', exact: true }).click()
  await expect(header(page).getByTestId('site-notice')).toContainText('guardado en curso')
  expect(reads.length, 'el reintento no reinicia el contexto durante la escritura').toBe(before)
  expect(await sentinel(page)).toBe('alive')

  expect(dialogs, 'ninguna salida ofreció confirmación').toEqual([])
  expect(switches).toHaveLength(0)
  await expect(field).toHaveValue(title)
  expect(writes).toHaveLength(1)

  // Liberada la escritura: resultado coherente, identidad y versión del servidor, sin duplicados.
  release.resolve()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible()
  const result = committed!
  await expect(page).toHaveURL(new RegExp(`[?&]id=${result.id}(&|$)`))
  await expect(page.getByText(`Versión ${result.version}.`)).toBeVisible()
  await expect(field).toHaveValue(title)
  expect(writes, 'una sola escritura enviada').toHaveLength(1)

  // Concluida la operación, el contexto desactualizado se actualiza (ya no hay trabajo local) y el sitio puede cambiar de nuevo.
  await page.unroute('**/api/editorial/active-site')
  const reloaded = page.waitForEvent('load')
  await header(page).getByRole('button', { name: 'Actualizar contexto', exact: true }).click()
  await reloaded
  await waitForAdminShell(page)
  await expect(selector(page)).toHaveValue('illapa-es')
  await selectSite(page, 'illapa-en') // el cambio de sitio vuelve a estar permitido
  await selectSite(page, 'illapa-es')
  expect(dialogs, 'ninguna salida ofreció confirmación').toEqual([])

  // Persistencia: un solo documento, con el identificador y la versión que el servidor confirmó.
  expect((await pagesWithTitle(context, 'illapa-es', title)).map(row => row.id)).toEqual([result.id])
  const persisted = await context.request.get(`/api/editorial/workspace?siteId=illapa-es&collection=pages&id=${result.id}`)
  expect(((await persisted.json()).resources as { document_id: string; version_id: string }[]).find(row => row.document_id === result.id)?.version_id).toBe(result.version)
  await page.goto(`/admin/editorial?modulo=paginas&id=${result.id}`)
  await expect(page.locator('[id="title"]')).toHaveValue(title)
})

test('H2 · otra pestaña elige sitio mientras se espera el Web Lock: el formulario local se conserva y el contexto queda desactualizado', async ({ context, page }) => {
  await authenticate(context)
  const lock = await holdSiteLock(context)
  await page.goto('/admin/plantillas?vista=nuevo')
  const field = page.locator('#template-title')
  await expect(field).toBeVisible()
  await field.fill(`Plantilla local ${stamp}`)
  await arm(page)
  await lock.waiting()
  await activate(context, 'illapa-es')
  await lock.release()
  await expect(header(page).getByTestId('site-stale')).toHaveAttribute('data-cause', 'other-tab')
  await expect(field).toHaveValue(`Plantilla local ${stamp}`)
  expect(await sentinel(page), 'no hubo recarga silenciosa').toBe('alive')
  await expect(selector(page)).toBeDisabled()
  // Actualizar es una decisión explícita: con cambios locales pide confirmación y, al rechazarla, conserva el formulario.
  page.once('dialog', dialog => void dialog.dismiss())
  await header(page).getByRole('button', { name: 'Actualizar contexto', exact: true }).click()
  await expect(field).toHaveValue(`Plantilla local ${stamp}`)
  expect(await sentinel(page)).toBe('alive')
})

test('H2 · sin trabajo local, el mismo cambio concurrente sí actualiza el contexto', async ({ context, page }) => {
  await authenticate(context)
  const lock = await holdSiteLock(context)
  await page.goto('/admin/plantillas?vista=nuevo')
  await expect(page.locator('#template-title')).toBeVisible()
  await lock.waiting()
  await activate(context, 'illapa-es')
  const reloaded = page.waitForEvent('load')
  await lock.release()
  await reloaded
  await waitForAdminShell(page)
  await expect(selector(page)).toHaveValue('illapa-es')
})

test('H1 · una escritura que empieza mientras se cambia de sitio impide la recarga posterior (decisión revalidada)', async ({ context, page }) => {
  const title = `Revalidada ${stamp}`
  await authenticate(context)
  page.on('dialog', dialog => void dialog.accept())
  await page.goto('/admin')
  await selectSite(page, 'illapa-es')
  await openNewEditorial(page, 'pages')
  const field = page.locator('[id="title"]')
  await arm(page)

  // La selección de sitio se aprueba con el formulario limpio y su envío queda retenido.
  const selectionHeld = deferred(), selectionRelease = deferred()
  await page.route('**/api/editorial/active-site', async route => {
    const request = route.request()
    if (request.method() !== 'POST' || request.postDataJSON()?.siteId !== 'illapa-en') return route.continue()
    selectionHeld.resolve()
    await selectionRelease.promise
    await route.continue()
  })
  await selector(page).selectOption('illapa-en')
  await selectionHeld.promise

  // Mientras tanto, la persona inicia un guardado, también retenido antes de enviarse.
  const writeHeld = deferred(), writeRelease = deferred()
  await page.route('**/api/pages/editorial', async route => {
    writeHeld.resolve()
    await writeRelease.promise
    await route.continue()
  })
  await field.fill(title)
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await writeHeld.promise

  selectionRelease.resolve()
  await expect(header(page).getByTestId('site-stale')).toHaveAttribute('data-cause', 'in-flight')
  expect(await sentinel(page)).toBe('alive')
  await expect(field).toHaveValue(title)

  // El servidor conserva su política: la escritura contra el contexto anterior no se acepta y el formulario sigue intacto.
  writeRelease.resolve()
  await expect(page.locator('.editorial-workspace').getByRole('alert')).toContainText('Sus cambios permanecen en el formulario')
  await expect(field).toHaveValue(title)
  expect(await pagesWithTitle(context, 'illapa-es', title)).toHaveLength(0)
  expect(await pagesWithTitle(context, 'illapa-en', title)).toHaveLength(0)
  expect(await sentinel(page)).toBe('alive')
})

/** Review of 4874b9b: a selection queued on the Web Lock decided at click time. */
async function queuedSelection(context: BrowserContext, page: Page) {
  await authenticate(context)
  await page.goto('/admin')
  await selectSite(page, 'illapa-es')
  await openNewEditorial(page, 'pages')
  const switches: unknown[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/editorial/active-site' && request.postDataJSON()?.siteId) switches.push(request.postDataJSON())
  })
  const lock = await holdSiteLock(context)
  await selector(page).selectOption('illapa-en') // clean at click time; queued behind the lock
  await lock.waiting()
  return { lock, switches }
}

test('H1 · una selección en cola en el Web Lock no cambia de sitio si mientras tanto empieza un guardado', async ({ context, page }) => {
  const title = `Cola con guardado ${stamp}`
  const { lock, switches } = await queuedSelection(context, page)
  const held = deferred(), release = deferred()
  await page.route('**/api/pages/editorial', async route => { held.resolve(); await release.promise; await route.continue() })
  await page.locator('[id="title"]').fill(title)
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await held.promise
  await lock.release()
  await expect(header(page).getByTestId('site-notice')).toContainText('guardado en curso')
  expect(switches, 'la selección no llegó a enviarse').toHaveLength(0)
  await expect(selector(page)).toHaveValue('illapa-es')
  release.resolve()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible()
  expect(await pagesWithTitle(context, 'illapa-es', title)).toHaveLength(1)
})

test('H2 · una selección en cola no autoriza descartar cambios escritos después del clic', async ({ context, page }) => {
  const { lock, switches } = await queuedSelection(context, page)
  await arm(page)
  await page.locator('[id="title"]').fill(`Cambios posteriores ${stamp}`)
  await lock.release()
  await expect(header(page).getByTestId('site-notice')).toContainText('cambios sin guardar')
  expect(switches).toHaveLength(0)
  expect(await sentinel(page)).toBe('alive')
  await expect(page.locator('[id="title"]')).toHaveValue(`Cambios posteriores ${stamp}`)
  await expect(selector(page)).toHaveValue('illapa-es')
})

test('H2 · el formulario de derivación también cuenta como trabajo local durante la reconciliación', async ({ context, page }) => {
  await authenticate(context)
  const lock = await holdSiteLock(context)
  await page.goto('/admin/plantillas?vista=desde-pagina')
  const field = page.locator('#derive-title-input')
  await expect(field).toBeVisible()
  await field.fill(`Derivada local ${stamp}`)
  await arm(page)
  await lock.waiting()
  await activate(context, 'illapa-es')
  await lock.release()
  await expect(header(page).getByTestId('site-stale')).toHaveAttribute('data-cause', 'other-tab')
  await expect(field).toHaveValue(`Derivada local ${stamp}`)
  expect(await sentinel(page)).toBe('alive')
})
