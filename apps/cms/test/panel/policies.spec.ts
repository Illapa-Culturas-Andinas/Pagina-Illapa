import { expect, test } from '@playwright/test'
import { selectSite, waitForAdminShell } from './editorial-context'

for (const role of ['admin', 'editor']) {
  test(`native policy collection for ${role}`, async ({ page }) => {
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(`ter10-${role}@example.test`)
    await page.locator('input[name="password"]').fill('ter10-disposable-editorial-password')
    await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
    await page.waitForURL('**/admin')
    await waitForAdminShell(page)
    if (role === 'editor') await selectSite(page, 'ter10-en')
    else await selectSite(page, 'ter10-sandbox')
    await page.goto('/admin/collections/editorial-policies/create')
    const save = page.getByRole('button', { name: 'Guardar', exact: true })
    if (role === 'editor') {
      await expect(page.locator('#field-siteKey')).toHaveCount(0)
      await expect(save).toHaveCount(0)
      return
    }
    await page.locator('#field-siteKey').fill('ter10-sandbox')
    await page.locator('#field-model input').fill('articles')
    await page.getByRole('option', { name: 'Artículos', exact: true }).click()
    await page.locator('#field-revision').fill('1')
    await page.locator('#field-reviewers').fill('2')
    await save.click()
    await page.waitForURL(/editorial-policies\/\d+$/)
    await expect(page.locator('#field-reviewers')).toHaveValue('2')
  })
}
