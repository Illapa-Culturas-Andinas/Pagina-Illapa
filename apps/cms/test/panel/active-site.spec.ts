import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { openNewEditorial, selectSite, waitForAdminShell } from './editorial-context'

test.skip(process.env.UNIFIED_E2E !== '1', 'Requires the disposable unified fixture')
const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const selector = (page: Page) => page.locator('[data-testid="site-selector"]:visible').first()
async function authenticate(context: BrowserContext, role = 'admin') {
  const response = await context.request.post('/api/users/login', { data: { email: `${prefix}-${role}@example.test`, password } })
  expect(response.status()).toBe(200)
  await context.clearCookies({ name: 'illapa-active-site' })
}

test('two tabs and duplicate header mounts perform one effective automatic selection', async ({ context }) => {
  await authenticate(context)
  let attempts = 0
  context.on('request', request => {
    if (request.url().endsWith('/api/editorial/active-site') && request.method() === 'POST' && request.postDataJSON()?.onlyIfUnset) attempts++
  })
  const first = await context.newPage(), second = await context.newPage()
  await Promise.all([first.goto('/admin'), second.goto('/admin')])
  await Promise.all([waitForAdminShell(first), waitForAdminShell(second)])
  expect(attempts).toBe(1)
  expect(await selector(first).inputValue()).toBe(await selector(second).inputValue())
  await selectSite(second, 'illapa-pt')
  await expect(selector(first)).toHaveValue('illapa-pt')
  await first.reload()
  await waitForAdminShell(first)
  expect(attempts).toBe(1)
})

test('a failed automatic request can be retried without a module-wide latch', async ({ context, page }) => {
  await authenticate(context)
  let attempts = 0
  await context.route('**/api/editorial/active-site', async route => {
    const request = route.request()
    if (request.method() === 'POST' && request.postDataJSON()?.onlyIfUnset && ++attempts === 1) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'Fallo de solicitud simulado' }] }) })
    } else await route.continue()
  })
  await page.goto('/admin')
  const header = page.locator('[data-testid="admin-site-context"]:visible').first()
  await expect(header.getByRole('alert')).toContainText('Fallo de solicitud simulado')
  await header.getByRole('button', { name: 'Reintentar', exact: true }).click()
  await waitForAdminShell(page)
  expect(attempts).toBe(2)
})

test('explicit and cross-tab switches preserve a dirty form until the editor confirms', async ({ context, page }) => {
  await authenticate(context)
  await page.goto('/admin')
  await waitForAdminShell(page)
  await selectSite(page, 'illapa-es')
  await openNewEditorial(page, 'pages')
  const title = page.locator('[id="title"]')
  await title.fill('Cambios locales sin guardar')
  page.once('dialog', dialog => dialog.dismiss())
  await selector(page).selectOption('illapa-en')
  await expect(selector(page)).toHaveValue('illapa-es')
  await expect(title).toHaveValue('Cambios locales sin guardar')
  const other = await context.newPage()
  await other.goto('/admin')
  await waitForAdminShell(other)
  await selectSite(other, 'illapa-en')
  await expect(page.locator('[data-testid="admin-site-context"]:visible').first().getByRole('alert')).toContainText('cambió en otra pestaña')
  await expect(title).toHaveValue('Cambios locales sin guardar')
  await expect(selector(page)).toBeDisabled()
  await page.close({ runBeforeUnload: false })
})

test('logout and a different authenticated user cannot retain a former account request', async ({ context, page }) => {
  await authenticate(context)
  await page.goto('/admin')
  await waitForAdminShell(page)
  const previous = await context.request.get('/api/editorial/active-site')
  const { actor } = await previous.json() as { actor: string }
  expect((await context.request.post('/api/users/logout')).status()).toBe(200)
  expect((await context.request.get('/api/editorial/active-site')).status()).toBe(403)
  await authenticate(context, 'editor')
  const stale = await context.request.post('/api/editorial/active-site', { data: { siteId: 'illapa-es', expectedActor: actor },
    headers: { origin: new URL(page.url()).origin } })
  expect(stale.status()).toBe(409)
  await page.reload()
  await waitForAdminShell(page)
  const current = await context.request.get('/api/editorial/active-site')
  expect((await current.json()).actor).not.toBe(actor)
})
