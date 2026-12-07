import { expect, type Page } from '@playwright/test'

/** ADR-007: the editorial workspace follows the server-side active site and
 * shows one module at a time. Specs select context exactly as a user does:
 * through the header site selector and the module links. */

export const moduleFor = (collection: string) =>
  collection === 'pages' ? 'paginas'
    : collection === 'categories' || collection === 'tags' ? 'categorias'
      : collection === 'site-settings' ? 'ajustes' : 'heredado'

export const moduleTitle: Record<string, string> = { paginas: 'Páginas', categorias: 'Categorías', heredado: 'Contenido heredado', ajustes: 'Ajustes del sitio' }
const listed = (collection: string) => ['pages', 'categories', 'tags'].includes(collection)
const createLabel: Record<string, string> = { pages: 'Crear página', categories: 'Crear categoría raíz', tags: 'Crear etiqueta' }

export async function editorialSection(page: Page, name: string) {
  const workspace = page.getByTestId('editorial-workspace')
  const title = name === 'Contenido' && listed(await workspace.getAttribute('data-collection') ?? '') ? 'Información general' : name
  await workspace.getByRole('navigation', { name: 'Secciones editoriales' }).getByRole('button', { name: title, exact: true }).click()
}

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
  await waitForAdminShell(page)
  const siteId = await page.locator('[data-testid="site-selector"]:visible').first().inputValue()
  const [response] = await Promise.all([
    page.waitForResponse(response => {
      const url = new URL(response.url())
      return response.request().method() === 'GET' && url.pathname === '/api/editorial/workspace' &&
        url.searchParams.get('siteId') === siteId && url.searchParams.get('collection') === collection && !url.searchParams.has('id')
    }),
    (async () => {
      await page.goto(`/admin/editorial?modulo=${target}${collection === 'tags' ? '&coleccion=tags' : ''}`)
      await expect(page.getByRole('heading', { level: 1, name: moduleTitle[target], exact: true })).toBeVisible()
      const type = page.locator('#editorial-type')
      if (target === 'heredado' && collection !== 'tours') {
        await expect(type).toBeVisible()
        await expect(type.locator('option[value="' + collection + '"]')).toHaveCount(1)
        await type.selectOption(collection)
        await expect(type).toHaveValue(collection)
      }
    })(),
  ])
  expect(response.status(), 'the selected site and module must load successfully').toBe(200)
  await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-site-id', siteId)
  await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-ready', 'true')
}

/** Opens the creation form through the module's authorized action. */
export async function openNewEditorial(page: Page, collection: string) {
  await openModule(page, collection)
  if (!listed(collection)) return
  const workspace = page.getByTestId('editorial-workspace')
  await workspace.getByRole('link', { name: createLabel[collection], exact: true }).click()
  await expect(workspace).toHaveAttribute('data-view', 'record')
  await expect(workspace).toHaveAttribute('data-ready', 'true')
}

/** A heading is already visible while the selected version is still loading.
 * Wait for that exact user-selected document response, then its applied state. */
export async function selectEditorialDocument(page: Page, title: string) {
  const workspace = page.getByTestId('editorial-workspace')
  const siteId = await workspace.getAttribute('data-site-id')
  const collection = await workspace.getAttribute('data-collection')
  if (collection && listed(collection)) {
    if (collection === 'pages') {
      await page.getByRole('searchbox', { name: 'Buscar páginas' }).fill(title)
      await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    } else {
      await page.getByRole('searchbox', { name: collection === 'tags' ? 'Buscar etiquetas' : 'Buscar categorías' }).fill(title)
      await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    }
    const link = workspace.getByRole('link', { name: title, exact: true })
    await expect(link).toHaveCount(1)
    const id = new URL((await link.getAttribute('href'))!, 'http://localhost').searchParams.get('id')
    const [response] = await Promise.all([
      page.waitForResponse(response => {
        const url = new URL(response.url())
        return response.request().method() === 'GET' && url.pathname === '/api/editorial/workspace' &&
          url.searchParams.get('siteId') === siteId && url.searchParams.get('collection') === collection && url.searchParams.get('id') === id
      }),
      link.click(),
    ])
    expect(response.status(), 'the selected document must load successfully').toBe(200)
    await expect(workspace).toHaveAttribute('data-document-id', id!)
    await expect(workspace).toHaveAttribute('data-ready', 'true')
    return
  }
  const selector = page.locator('#editorial-document')
  const option = selector.locator('option').filter({ hasText: new RegExp('^' + title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') })
  await expect(option).toHaveCount(1)
  const id = await option.getAttribute('value')
  if (await selector.inputValue() !== id) {
    const [response] = await Promise.all([
      page.waitForResponse(response => {
        const url = new URL(response.url())
        return response.request().method() === 'GET' && url.pathname === '/api/editorial/workspace' &&
          url.searchParams.get('siteId') === siteId && url.searchParams.get('collection') === collection && url.searchParams.get('id') === id
      }),
      selector.selectOption({ label: title }),
    ])
    expect(response.status(), 'the selected document must load successfully').toBe(200)
  }
  await expect(workspace).toHaveAttribute('data-document-id', id!)
  await expect(workspace).toHaveAttribute('data-ready', 'true')
}

/** Active site + module in one step, as the specs previously did with the in-page site select. */
export async function openEditorial(page: Page, siteId: string, collection = 'pages') {
  if (new URL(page.url()).pathname !== '/admin') await page.goto('/admin')
  await selectSite(page, siteId)
  await openModule(page, collection)
}
