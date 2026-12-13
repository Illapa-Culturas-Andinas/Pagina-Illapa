import { test, expect, type Page } from '@playwright/test'
import { selectSite } from './editorial-context'

/** Real Payload form-state reconstruction, six types, repeated replacements,
 * save/reload, version and original-definition integrity. No timing sleeps. */
test('copying all declarative fields replaces one coherent form without duplicate or stale rows', async ({ page, request }) => {
  const email = process.env.CMS_TEST_ADMIN_EMAIL ?? 'ter10-admin@example.test'
  const password = process.env.CMS_TEST_ADMIN_PASSWORD ?? 'ter10-disposable-editorial-password'
  const login = await request.post('/api/users/login', { data: { email, password } })
  expect(login.ok()).toBe(true)
  const token = (await login.json()).token
  const headers = { authorization: `JWT ${token}` }
  const stamp = Date.now().toString(36)
  const siteId = `copy-${stamp}`
  const created = await request.post('/api/sites', { headers, data: { siteId, name: `Copia ${stamp}`, primaryLocale: 'es', market: 'global', status: 'draft' } })
  expect(created.status()).toBe(201)
  const site = (await created.json()).doc.id
  const attributes = [
    { key: 'title', label: 'Título', type: 'text', required: true, maxLength: 40, isPublic: true },
    { key: 'notes', label: 'Notas', type: 'textarea', required: false, maxLength: 400, isPublic: false },
    { key: 'days', label: 'Días', type: 'integer', required: false, min: 1, max: 30, isPublic: true },
    { key: 'featured', label: 'Destacado', type: 'boolean', required: false, isPublic: true },
    { key: 'since', label: 'Desde', type: 'date', required: false, isPublic: true },
    { key: 'level', label: 'Nivel', type: 'select', required: false, options: 'easy\nhard', isPublic: true },
  ]
  const sourceResponse = await request.post('/api/declarative-definitions?depth=0', { headers, data: { site, key: 'copy-fields', version: 1, label: 'Ficha original', attributes } })
  expect(sourceResponse.status()).toBe(201)
  const source = (await sourceResponse.json()).doc
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await selectSite(page, siteId)
  await page.goto('/admin/collections/declarative-definitions/create')
  await page.locator('#declarative-definition-site').selectOption(String(site))
  await page.locator('#field-key').fill('copy-fields')
  await page.locator('#field-label').fill('Etiqueta editada sin guardar')
  await expect(page.locator('#declarative-definition-version')).toHaveValue('2')
  const field = (index: number, name: string) => page.locator(`#field-attributes__${index}__${name}`)
  const reveal = async (page: Page, index: number) => {
    const row = page.locator('#field-attributes .array-field__row').nth(index)
    await row.scrollIntoViewIfNeeded()
    await expect(field(index, 'key')).toBeVisible()
  }
  for (let replacement = 0; replacement < 3; replacement++) {
    const button = page.getByRole('button', { name: replacement ? 'Reemplazar campos con los de v1' : 'Copiar campos de v1', exact: true })
    const reconstructed = page.waitForResponse(response => response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/admin/collections/declarative-definitions/create' &&
      /"renderAllFields"\s*:\s*true/.test(response.request().postData() ?? ''))
    await button.click()
    expect((await reconstructed).ok()).toBe(true)
    const replaced = page.getByRole('button', { name: 'Reemplazar campos con los de v1', exact: true })
    await expect(replaced).toHaveAttribute('aria-busy', 'false')
    await expect(replaced).toBeEnabled()
    await expect(page.locator('#field-label')).toHaveValue('Etiqueta editada sin guardar')
    for (const [index, attribute] of attributes.entries()) {
      await reveal(page, index)
      await expect(field(index, 'key')).toHaveValue(attribute.key)
      await expect(field(index, 'type')).toHaveValue(attribute.type)
    }
    await expect(field(6, 'key')).toHaveCount(0)
    await expect(field(5, 'options')).toHaveValue('easy\nhard')
    await reveal(page, 2)
    await expect(field(2, 'min')).toHaveValue('1')
    await expect(field(2, 'max')).toHaveValue('30')
  }
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await page.waitForURL(/\/declarative-definitions\/\d+$/)
  const id = Number(new URL(page.url()).pathname.split('/').pop())
  const storedResponse = await request.get(`/api/declarative-definitions/${id}?depth=0`, { headers })
  expect(storedResponse.ok()).toBe(true)
  const stored = await storedResponse.json()
  expect(stored.version).toBe(2)
  expect(stored.label).toBe('Etiqueta editada sin guardar')
  expect(stored.attributes.map((row: { key: string }) => row.key)).toEqual(attributes.map(row => row.key))
  expect(new Set(stored.attributes.map((row: { id: string }) => row.id)).size).toBe(6)
  expect(stored.attributes.every((row: { id: string }) => !source.attributes.some((original: { id: string }) => original.id === row.id))).toBe(true)
  expect(await (await request.get(`/api/declarative-definitions/${source.id}?depth=0`, { headers })).json()).toEqual(source)
  await page.reload()
  await reveal(page, 5)
  await expect(field(5, 'options')).toHaveValue('easy\nhard')
})
