import { test, expect } from '@playwright/test'

test('disposable travel resources are visible to site members in the native collection panel', async ({ page }) => {
  test.skip(process.env.TRAVEL_PROOF_PANEL !== '1', 'Requires the editorial integration fixture')
  await page.goto('/admin/collections/travel-resources')
  await expect(page).toHaveURL(/\/admin\/login/)
  await page.locator('input[name="email"]').fill('editor@example.test')
  await page.locator('input[name="password"]').fill('ter9-disposable-integration-password')
  await page.getByRole('button', { name: 'Login', exact: true }).click()
  await page.waitForURL(url => !url.pathname.endsWith('/login'))
  await page.goto('/admin/collections/travel-resources')
  await expect(page.getByText('Reviewed while site is draft', { exact: true }).first()).toBeVisible()
  await expect(page.locator('a[href$="/travel-resources/create"]')).toHaveCount(0)
  const relations: Record<string, number> = {}
  for (const [target, field] of [['categories', 'category'], ['tags', 'tag']]) {
    const created = await page.request.post('/api/' + target + '/editorial', {
      data: { action: 'create', siteId: 'illapa-lifecycle', content: { title: 'Panel reference' } },
    })
    expect(created.status()).toBe(200)
    relations[field] = Number((await created.json()).id)
  }
  const created = await page.request.post('/api/travel-resources/editorial', {
    data: { action: 'create', siteId: 'illapa-lifecycle', content: { title: 'Field guide', ...relations,
      sections: [{ blockType: 'prose', heading: 'Packing' }] } },
  })
  expect(created.status()).toBe(200)
  const { id } = await created.json()
  const saved = await page.request.get('/api/travel-resources/' + id + '?draft=true&depth=0')
  expect(await saved.json()).toMatchObject({ title: 'Field guide', ...relations, sections: [{ blockType: 'prose', heading: 'Packing' }] })
})


test('registered fixture can be authored in the editorial workspace', async ({ page }) => {
  test.skip(process.env.TRAVEL_PROOF_PANEL !== '1', 'Requires the editorial integration fixture')
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill('editor@example.test')
  await page.locator('input[name="password"]').fill('ter9-disposable-integration-password')
  await page.getByRole('button', { name: 'Login', exact: true }).click()
  await page.waitForURL(url => !url.pathname.endsWith('/login'))
  await page.goto('/admin/editorial')
  await expect(page.getByRole('heading', { name: 'Espacio editorial', exact: true })).toBeVisible()
  await page.getByLabel('Sitio', { exact: true }).selectOption('illapa-en')
  await page.getByLabel('Tipo de contenido', { exact: true }).selectOption('travel-resources')
  await expect(page.locator('#editorial-type option:checked')).toHaveText('Recursos de viaje')
  const title = 'Workspace travel fixture ' + Date.now().toString(36)
  await page.locator('[id="title"]').fill(title)
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/draft/)).toBeVisible()
  await page.locator('[id="title"]').fill(title + ' updated')
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/draft/)).toBeVisible()
  await page.getByText('Historial de decisiones y rutas', { exact: true }).click()
  await expect(page.getByText(/usuario #/).first()).toBeVisible()
})
