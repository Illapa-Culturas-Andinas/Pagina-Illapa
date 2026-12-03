import { test, expect, type Page } from '@playwright/test'

// Runs only after content.integration.ts on its dedicated disposable database.
// All authoring/decisions below use visible UI, never privileged write APIs.
async function login(page: Page, role: string) {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`ter10-${role}@example.test`)
  await page.locator('input[name="password"]').fill('ter10-disposable-editorial-password')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  const openMenu = page.getByRole('button', { name: 'Abrir Menú', exact: true })
  if (await openMenu.isVisible()) await openMenu.click()
  await page.getByRole('link', { name: 'Espacio editorial' }).click()
  await expect(page.getByRole('heading', { name: 'Espacio editorial', exact: true })).toBeVisible()
  const closeMenu = page.getByRole('button', { name: 'Cerrar Menú', exact: true })
  if (await closeMenu.isVisible()) await closeMenu.click()
  await page.getByLabel('Sitio', { exact: true }).selectOption('ter10-en')
  await expect(page.locator('[id="pathname"]')).toBeVisible()
}

test('independent users edit, approve and publish private settings', async ({ browser }) => {
  for (const role of ['editor', 'reviewer', 'publisher']) {
    const page = await browser.newPage()
    try {
      await login(page, role)
      await page.getByLabel('Tipo de contenido', { exact: true }).selectOption('site-settings')
      await page.getByLabel('Documento', { exact: true }).selectOption({ label: 'Settings fixture' })
      await expect(page.locator('#title')).toHaveValue('Settings fixture')
      if (role === 'editor') {
        await page.locator('#tagline').fill('Chromium editorial journey')
        await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
        await expect(page.getByText(/Operación completada: draft/)).toBeVisible()
        await page.getByRole('button', { name: 'Publicación', exact: true }).click()
        await page.getByRole('button', { name: 'Enviar a revisión', exact: true }).click()
        await expect(page.getByText(/Operación completada: in-review/)).toBeVisible()
      } else {
        await expect(page.locator('#tagline')).toHaveValue('Chromium editorial journey')
        await page.getByRole('button', { name: 'Publicación', exact: true }).click()
        const review = role === 'reviewer'
        await page.getByRole('button', { name: review ? 'Aprobar versión' : 'Publicar versión aprobada', exact: true }).click()
        await expect(page.getByText(review ? /Operación completada: approved/ : /Operación completada: published/)).toBeVisible()
      }
    } finally { await page.close() }
  }
})
