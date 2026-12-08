import { expect, test } from '@playwright/test'

test.skip(process.env.UNIFIED_E2E !== '1', 'Requiere el fixture desechable unificado (UNIFIED_E2E=1)')

test('un redactor de sitio consulta el catálogo y las versiones, con el uso global protegido', async ({ page }) => {
  const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`${prefix}-editor@example.test`)
  await page.locator('input[name="password"]').fill(process.env.ILLAPA_E2E_PASSWORD ?? '')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')

  await page.goto('/admin/componentes')
  await expect(page.getByRole('heading', { name: 'Catálogo global', exact: true })).toBeVisible()
  const faq = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Preguntas frecuentes', exact: true }) })
  await faq.getByText('Campos y límites', { exact: true }).click()
  await expect(faq.getByText(/hasta 30 elementos/)).toBeVisible()
  const hero = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Portada', exact: true }) })
  await expect(hero.getByText('Perfiles admitidos: home, category-landing.')).toBeVisible()
  await expect(page.getByRole('link', { name: /^Ver uso de / })).toHaveCount(0)

  await page.goto('/admin/componentes?vista=versiones')
  const versions = page.getByRole('table')
  await expect(versions.getByRole('row').filter({ hasText: 'Preguntas frecuentes (faq)' }).getByRole('cell')).toHaveText(['1', '1'])

  await page.goto('/admin/componentes?vista=uso&tipo=faq')
  await expect(page.getByRole('alert').filter({ hasText: 'No tiene acceso a esta vista de componentes.' })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  expect((await page.request.get('/api/templates/workspace')).status()).toBe(403)
})
