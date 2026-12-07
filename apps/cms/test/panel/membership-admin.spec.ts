import { expect, test, type Page } from '@playwright/test'
import { waitForAdminShell } from './editorial-context'

const password = 'ter10-disposable-editorial-password'

async function selectField(page: Page, field: string, query: string) {
  const container = page.locator(`#field-${field}`)
  await container.locator('input').fill(query)
  // Scoped to the field: the header site selector renders native options with the same names.
  await container.getByRole('option', { name: query, exact: true }).click()
}

async function grant(page: Page, email: string, site: string, role: string) {
  await page.goto('/admin/collections/site-memberships/create')
  await waitForAdminShell(page)
  await selectField(page, 'user', email)
  await selectField(page, 'site', site)
  await selectField(page, 'authorizationRole', role)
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
  await waitForAdminShell(page)
  const menu = page.getByRole('button', { name: 'Abrir Menú', exact: true })
  if (await menu.isVisible()) await menu.click()
  const modules = page.getByRole('navigation', { name: 'Módulos principales' })
  // TER-43: modules are expandable groups; their submodules are the links.
  await expect(modules.getByRole('button', { name: 'Usuarios', exact: true })).toBeVisible()
  await modules.getByRole('button', { name: 'Configuración', exact: true }).click()
  await expect(modules.getByRole('link', { name: 'Sitios y mercados', exact: true })).toHaveAttribute('href', '/admin/collections/sites')
  await page.goto('/admin/personas')
  await expect(page.getByRole('main').getByRole('link', { name: 'Accesos por sitio', exact: true })).toHaveAttribute('href', '/admin/collections/site-memberships')

  await page.goto('/admin/collections/users/create')
  await waitForAdminShell(page)
  await page.locator('#field-email').fill(email)
  await page.locator('#field-password').fill(password)
  await page.locator('#field-confirm-password').fill(password)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await page.waitForURL(/\/admin\/collections\/users\/\d+$/)

  const retainedGrant = await grant(page, email, 'ter10-en', 'Editor')
  // Sites uses `name` as its native Payload option title, while the workspace
  // and authorization contract use the stable `siteId`.
  const revokedGrant = await grant(page, email, 'Editorial sandbox', 'Revisor')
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

  // Revoke one membership from the native list.
  const revokedId = revokedGrant.match(/\/(\d+)$/)?.[1]
  expect(revokedId).toBeTruthy()
  await page.goto('/admin/collections/site-memberships')
  await waitForAdminShell(page)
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
