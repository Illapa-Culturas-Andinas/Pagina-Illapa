import { expect, test, type Page } from '@playwright/test'

const password = 'ter10-disposable-editorial-password'

async function selectField(page: Page, field: string, query: string) {
  const input = page.locator(`#field-${field} input`)
  await input.fill(query)
  await page.getByRole('option', { name: query, exact: true }).click()
}

async function grant(page: Page, email: string, site: string, role: string) {
  await page.goto('/admin/collections/site-memberships/create')
  await selectField(page, 'user', email)
  await selectField(page, 'site', site)
  await selectField(page, 'role', role)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await page.waitForURL(/\/admin\/collections\/site-memberships\/\d+$/)
  return page.url()
}

test('administrator grants two site roles in native Payload UI and revokes one', async ({ page, playwright }) => {
  const email = `panel-grants-${Date.now()}@example.test`
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill('ter10-admin@example.test')
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  const menu = page.getByRole('button', { name: 'Abrir Menú', exact: true })
  if (await menu.isVisible()) await menu.click()
  const modules = page.getByRole('navigation', { name: 'Módulos principales' })
  await expect(modules.getByRole('link', { name: 'Usuarios', exact: true })).toBeVisible()
  await modules.getByRole('link', { name: 'Configuración', exact: true }).click()
  const settings = page.getByRole('main')
  await expect(settings.getByRole('heading', { name: 'Personas y permisos', exact: true })).toBeVisible()
  await expect(settings.getByRole('link', { name: /^Membresías/ })).toHaveAttribute('href', '/admin/collections/site-memberships')

  await page.goto('/admin/collections/users/create')
  await page.locator('#field-email').fill(email)
  await page.locator('#field-password').fill(password)
  await page.locator('#field-confirm-password').fill(password)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await page.waitForURL(/\/admin\/collections\/users\/\d+$/)

  const retainedGrant = await grant(page, email, 'ter10-en', 'editor')
  // Sites uses `name` as its native Payload option title, while the workspace
  // and authorization contract use the stable `siteId`.
  const revokedGrant = await grant(page, email, 'Editorial sandbox', 'reviewer')
  expect(retainedGrant).not.toBe(revokedGrant)
  // A member login must use a separate cookie jar, or it replaces the
  // administrator's browser session before the native revocation step.
  const memberAPI = await playwright.request.newContext({ baseURL: new URL(page.url()).origin })
  const login = await memberAPI.post('/api/users/login', { data: { email, password } })
  expect(login.status()).toBe(200)
  const { token } = await login.json() as { token: string }
  const workspace = (siteId: string) => memberAPI.get(`/api/editorial/workspace?siteId=${siteId}`, {
    headers: { authorization: `JWT ${token}` },
  })
  for (const [siteId, role] of [['ter10-en', 'editor'], ['ter10-sandbox', 'reviewer']]) {
    const response = await workspace(siteId)
    expect(response.status()).toBe(200)
    const body = await response.json() as { sites: { site_id: string; roles: string[] }[] }
    expect(body.sites.find(site => site.site_id === siteId)?.roles).toContain(role)
  }

  // Immutable grants have no edit action menu. Revoke from the native list's
  // selection action, which remains available to administrators.
  const revokedId = revokedGrant.match(/\/(\d+)$/)?.[1]
  expect(revokedId).toBeTruthy()
  await page.goto('/admin/collections/site-memberships')
  await page.locator(`tr[data-id="${revokedId}"] .select-row__checkbox input`).check()
  await page.locator('.delete-documents__toggle').click()
  await page.locator('#confirm-action').click()
  await expect(page.locator(`tr[data-id="${revokedId}"]`)).toHaveCount(0)
  expect((await workspace('ter10-sandbox')).status()).toBe(403)
  expect((await workspace('ter10-en')).status()).toBe(200)

  const memberGrant = await memberAPI.post('/api/site-memberships', {
    headers: { authorization: `JWT ${token}` }, data: { user: 1, site: 1, role: 'publisher' },
  })
  expect(memberGrant.status()).toBe(403)
  await memberAPI.dispose()
})
