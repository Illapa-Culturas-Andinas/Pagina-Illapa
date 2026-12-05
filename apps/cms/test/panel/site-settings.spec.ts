import { test, expect, type Page } from '@playwright/test'
import { openEditorial } from './editorial-context'

// Runs only after content.integration.ts on its dedicated disposable database.
// All authoring/decisions below use visible UI, never privileged write APIs.
async function login(page: Page, role: string) {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`ter10-${role}@example.test`)
  await page.locator('input[name="password"]').fill('ter10-disposable-editorial-password')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await openEditorial(page, 'ter10-en', 'site-settings')
}

test('independent users edit, approve and publish private settings', async ({ browser }) => {
  for (const role of ['editor', 'reviewer', 'publisher']) {
    const page = await browser.newPage()
    try {
      await login(page, role)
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
