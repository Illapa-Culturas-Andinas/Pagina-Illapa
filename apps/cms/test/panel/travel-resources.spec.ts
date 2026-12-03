import { test, expect } from '@playwright/test'

test('disposable travel resources are visible to site members in the native collection panel', async ({ page }) => {
  test.skip(process.env.TRAVEL_PROOF_PANEL !== '1', 'Requires the editorial integration fixture')
  await page.goto('/admin/collections/travel-resources')
  await expect(page).toHaveURL(/\/admin\/login/)
  await page.locator('input[name="email"]').fill('editor@example.test')
  await page.locator('input[name="password"]').fill('ter9-disposable-integration-password')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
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


test('registered fixture completes a governed editorial journey in the workspace', async ({ browser }) => {
  test.skip(process.env.TRAVEL_PROOF_PANEL !== '1', 'Requires the editorial integration fixture')
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext(), browser.newContext()])
  const [editor, reviewer, publisher, outsider] = await Promise.all(contexts.map(context => context.newPage()))
  const password = 'ter9-disposable-integration-password'
  const login = async (page: typeof editor, email: string, site: string) => {
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
    await page.waitForURL(url => !url.pathname.endsWith('/login'))
    await page.goto('/admin/editorial')
    await expect(page.getByRole('heading', { name: 'Espacio editorial', exact: true })).toBeVisible()
    await page.getByLabel('Sitio', { exact: true }).selectOption(site)
  }
  const selectModel = async (page: typeof editor, model: string) => {
    await page.getByLabel('Tipo de contenido', { exact: true }).selectOption(model)
    await expect(page.locator('#editorial-type')).toHaveValue(model)
  }
  const choose = async (page: typeof editor, id: string, text: string) => {
    const option = page.locator(`[id="${id}"] option`).filter({ hasText: text }).first()
    const value = await option.getAttribute('value')
    expect(value).toBeTruthy()
    await page.locator(`[id="${id}"]`).selectOption(value!)
  }
  const suffix = Date.now().toString(36), title = 'Workspace travel ' + suffix
  try {
    await login(editor, 'editor@example.test', 'illapa-lifecycle')
    await selectModel(editor, 'categories')
    const categoryTitle = 'Workspace category ' + suffix
    await editor.locator('[id="title"]').fill(categoryTitle)
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.getByText(/completada: draft/)).toBeVisible()
    await selectModel(editor, 'travel-resources')
    await expect(editor.locator('#editorial-type option:checked')).toHaveText('Recursos de viaje')
    await editor.locator('[id="title"]').fill(title)
    await editor.getByRole('button', { name: 'SEO y relaciones', exact: true }).click()
    await choose(editor, 'category', categoryTitle)
    await editor.getByRole('button', { name: 'Contenido', exact: true }).click()
    await editor.getByRole('button', { name: /Texto/ }).click()
    await editor.locator('[id="sections.0.heading"]').fill('Practical information')
    await editor.locator('[id="sections.0.body"]').fill('Governed fixture prose')
    await editor.getByRole('button', { name: 'Añadir Imagen gobernada', exact: true }).click()
    await editor.locator('[id="sections.1.heading"]').fill('Governed image')
    await choose(editor, 'sections.1.image', 'Workspace image')
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.getByText(/completada: draft/)).toBeVisible()
    await editor.locator('[id="title"]').fill(title + ' updated')
    await editor.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
    await expect(editor.getByText(/completada: draft/)).toBeVisible()
    await editor.getByRole('button', { name: 'Publicación', exact: true }).click()
    await editor.getByRole('button', { name: /Enviar a revis/ }).click()
    await expect(editor.getByText(/completada: in-review/)).toBeVisible()
    await login(reviewer, 'reviewer2@example.test', 'illapa-lifecycle')
    await selectModel(reviewer, 'travel-resources')
    await reviewer.getByLabel('Documento', { exact: true }).selectOption({ label: title + ' updated' })
    await reviewer.getByRole('button', { name: 'Publicación', exact: true }).click()
    await reviewer.getByRole('button', { name: /Aprobar versi/ }).click()
    await expect(reviewer.getByText(/completada: approved/)).toBeVisible()
    await login(publisher, 'publisher@example.test', 'illapa-lifecycle')
    await selectModel(publisher, 'travel-resources')
    await publisher.getByLabel('Documento', { exact: true }).selectOption({ label: title + ' updated' })
    await publisher.getByRole('button', { name: 'Publicación', exact: true }).click()
    await publisher.getByRole('button', { name: /Publicar versi/ }).click()
    await expect(publisher.getByText(/completada: published/)).toBeVisible()
    await publisher.getByText('Historial de decisiones y rutas', { exact: true }).click()
    await expect(publisher.getByText(/usuario #/).first()).toBeVisible()
    await login(outsider, 'outsider@example.test', 'illapa-other')
    await expect(outsider.getByLabel('Sitio', { exact: true }).locator('option[value="illapa-lifecycle"]')).toHaveCount(0)
  } finally { await Promise.allSettled(contexts.map(context => context.close())) }
})
