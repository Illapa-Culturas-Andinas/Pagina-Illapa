import { expect, type Page } from '@playwright/test'

/** ADR-007: the editorial workspace follows the server-side active site and
 * shows one module at a time. Specs select context exactly as a user does:
 * through the header site selector and the module links. */

export const moduleFor = (collection: string) =>
  collection === 'pages' ? 'paginas'
    : collection === 'categories' || collection === 'tags' ? 'categorias'
      : collection === 'site-settings' ? 'ajustes' : 'heredado'

export const moduleTitle: Record<string, string> = { paginas: 'Páginas', categorias: 'Categorías', heredado: 'Contenido heredado', ajustes: 'Ajustes del sitio' }

/** Waits for the admin shell to finish loading and hydrate after login. Clicks and
 * navigations issued before hydration are silently lost or aborted by the shell. */
export async function waitForAdminShell(page: Page) {
  await expect(page.locator('[data-testid="admin-site-context"]:visible').first()).toHaveAttribute('data-ready', 'true')
  const selector = page.locator('[data-testid="site-selector"]:visible').first()
  await expect(selector).toBeVisible()
  // With no stored active site the selector auto-selects the first site and
  // reloads; wait until that settles so later selections are not overwritten.
  await expect(selector).not.toHaveValue('')
}

/** Selects the active site with the visible header selector. */
export async function selectSite(page: Page, siteId: string) {
  await waitForAdminShell(page)
  const selector = page.locator('[data-testid="site-selector"]:visible').first()
  await expect(selector).toBeEnabled()
  await expect(selector).not.toHaveValue('')
  if (await selector.inputValue() === siteId) return
  await Promise.all([page.waitForEvent('load'), selector.selectOption(siteId)])
  await waitForAdminShell(page)
  await expect(page.locator('[data-testid="site-selector"]:visible').first()).toHaveValue(siteId)
}

/** Opens the module that owns `collection` on the active site. */
export async function openModule(page: Page, collection: string) {
  const target = moduleFor(collection)
  await page.goto(`/admin/editorial?modulo=${target}`)
  await expect(page.getByRole('heading', { level: 1, name: moduleTitle[target], exact: true })).toBeVisible()
  const type = page.locator('#editorial-type')
  if (!['pages', 'site-settings'].includes(collection)) {
    await expect(type).toBeVisible()
    await expect(type.locator('option[value="' + collection + '"]')).toHaveCount(1)
    await type.selectOption(collection)
    await expect(type).toHaveValue(collection)
  }
}

/** Active site + module in one step, as the specs previously did with the in-page site select. */
export async function openEditorial(page: Page, siteId: string, collection = 'pages') {
  if (new URL(page.url()).pathname !== '/admin') await page.goto('/admin')
  await selectSite(page, siteId)
  await openModule(page, collection)
}
