import { expect, type Page } from '@playwright/test'

/** ADR-007: the editorial workspace follows the server-side active site and
 * shows one module at a time. Specs select context exactly as a user does:
 * through the header site selector and the module links. */

export const moduleFor = (collection: string) =>
  collection === 'pages' ? 'paginas'
    : collection === 'categories' || collection === 'tags' ? 'categorias'
      : collection === 'site-settings' ? 'ajustes' : 'heredado'

export const moduleTitle: Record<string, string> = { paginas: 'Páginas', categorias: 'Categorías', heredado: 'Contenido heredado', ajustes: 'Ajustes del sitio' }

/** Selects the active site with the visible header selector. */
export async function selectSite(page: Page, siteId: string) {
  const selector = page.getByTestId('site-selector')
  await expect(selector).toBeVisible()
  if (await selector.inputValue() === siteId) return
  await Promise.all([page.waitForEvent('load'), selector.selectOption(siteId)])
  await expect(page.getByTestId('site-selector')).toHaveValue(siteId)
}

/** Opens the module that owns `collection` on the active site. */
export async function openModule(page: Page, collection: string) {
  const target = moduleFor(collection)
  await page.goto(`/admin/editorial?modulo=${target}`)
  await expect(page.getByRole('heading', { level: 1, name: moduleTitle[target], exact: true })).toBeVisible()
  const type = page.locator('#editorial-type')
  if (await type.count()) await type.selectOption(collection)
}

/** Active site + module in one step, as the specs previously did with the in-page site select. */
export async function openEditorial(page: Page, siteId: string, collection = 'pages') {
  await page.goto('/admin')
  await selectSite(page, siteId)
  await openModule(page, collection)
}
