import { expect, test, type Page } from '@playwright/test'
import { openEditorial } from './editorial-context'

const web = process.env.TER40_WEB_URL
const password = process.env.TER40_TEST_PASSWORD
const title = 'Marca publicada desde el panel PT'

function field(page: Page, id: string) {
  return page.locator(`[id="${id}"]`)
}
async function section(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Secciones de configuración' }).getByRole('button', { name, exact: true }).click()
}

async function openSettings(page: Page, role: string, currentTitle: string) {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`ter40-${role}@example.test`)
  await page.locator('input[name="password"]').fill(password!)
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await openEditorial(page, 'illapa-pt', 'site-settings')
  await page.getByLabel('Documento', { exact: true }).selectOption({ label: currentTitle })
  await expect(field(page, 'title')).toHaveValue(currentTitle)
}

async function chrome(page: Page, path: string) {
  const response = await page.goto(new URL(path, web).href)
  expect(response?.status()).toBe(200)
  return page.locator('header.site-header, footer.site-footer').allTextContents()
}

test('escenario 9: publicar ajustes y comprobar el sitio activo y los otros mercados', async ({ browser }) => {
  test.skip(!web || !password, 'Requiere el fixture desechable TER-40 y CMS/web en ejecución')
  const publicPage = await browser.newPage()
  const en = await chrome(publicPage, '/')
  const es = await chrome(publicPage, '/es/')
  const previous = await chrome(publicPage, '/pt/')
  await expect(publicPage.locator('header.site-header img')).toHaveAttribute('alt', 'Logo PT alt')
  await expect(publicPage).toHaveTitle('SEO verificado PT')

  for (const role of ['editor', 'reviewer', 'publisher']) {
    const page = await browser.newPage()
    try {
      await openSettings(page, role, role === 'editor' ? 'Marca verificada PT' : title)
      if (role === 'editor') {
        await field(page, 'title').fill(title)
        await field(page, 'tagline').fill('Cabecera publicada PT')
        await field(page, 'brandTone').selectOption('natural')
        const logo = field(page, 'logo')
        const asset = await logo.locator('option').filter({ hasText: 'Logo PT alternativo' }).getAttribute('value')
        expect(asset).toBeTruthy()
        await logo.selectOption(asset!)
        await field(page, 'favicon').selectOption(asset!)
        await section(page, 'Encabezado y pie')
        await field(page, 'headerMode').selectOption('brand')
        await field(page, 'headerMode').selectOption('brand-and-tagline')
        await section(page, 'Contacto y redes')
        await field(page, 'contactName').fill('Equipe publicada')
        await field(page, 'contactPhone').fill('+551130002345')
        await field(page, 'contactEmail').fill('contato-publicado@example.test')
        await field(page, 'contactWhatsapp').fill('+5511998877665')
        await field(page, 'contactAddress').fill('Rua publicada 42')
        await expect(field(page, 'socialLinks.0.externalUrl')).toBeVisible()
        await field(page, 'socialLinks.0.externalUrl').fill('https://www.instagram.com/publicado/')
        await section(page, 'Menús y navegación')
        await expect(field(page, 'mainNavigation.0.target')).toHaveCount(0)
        await expect(field(page, 'mainNavigation.0.externalUrl')).toHaveCount(0)
        await expect(field(page, 'mainNavigation.0.subItems.2.target')).toHaveCount(0)
        await page.getByRole('button', { name: 'Añadir Navegación principal', exact: true }).click()
        await expect(field(page, 'mainNavigation.1.linkKind')).toHaveValue('page')
        await expect(field(page, 'mainNavigation.1.externalUrl')).toHaveCount(0)
        await page.getByRole('button', { name: 'Quitar 2 · Navegación principal', exact: true }).click()
        await field(page, 'mainNavigation.0.label').fill('Menu publicado')
        await field(page, 'mainNavigation.0.subItems.0.label').fill('Eventos da categoria')
        await field(page, 'mainNavigation.0.subItems.1.label').fill('Página do mercado')
        await field(page, 'mainNavigation.0.subItems.1.hidden').uncheck()
        await field(page, 'mainNavigation.0.subItems.2.externalUrl').fill('https://example.com/painel/')
        await section(page, 'Encabezado y pie')
        await field(page, 'footerColumns.0.heading').fill('Rodapé publicado')
        await field(page, 'footerColumns.0.links.0.label').fill('Política externa')
        await field(page, 'footerColumns.0.links.0.externalUrl').fill('https://example.com/politica/')
        await section(page, 'SEO')
        await field(page, 'seoTitle').fill('SEO publicado no painel PT')
        await field(page, 'seoDescription').fill('Descrição publicada no painel')
        await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
        await expect(page.getByText(/Operación completada: draft/)).toBeVisible()
        expect(await chrome(publicPage, '/pt/')).toEqual(previous)
        await page.getByRole('button', { name: 'Publicación', exact: true }).click()
        await page.getByRole('button', { name: 'Enviar a revisión', exact: true }).click()
        await expect(page.getByText(/Operación completada: in-review/)).toBeVisible()
      } else {
        await page.getByRole('button', { name: 'Publicación', exact: true }).click()
        const review = role === 'reviewer'
        await page.getByRole('button', { name: review ? 'Aprobar versión' : 'Publicar versión aprobada', exact: true }).click()
        await expect(page.getByText(review ? /Operación completada: approved/ : /Operación completada: published/)).toBeVisible()
        if (review) expect(await chrome(publicPage, '/pt/')).toEqual(previous)
      }
    } finally { await page.close() }
  }

  try {
    await chrome(publicPage, '/pt/')
    const header = publicPage.locator('header.site-header')
    const footer = publicPage.locator('footer.site-footer')
    await expect(header.getByText('Cabecera publicada PT')).toBeVisible()
    await expect(header.getByText('Menu publicado')).toBeVisible()
    await expect(header.getByRole('link', { name: 'Eventos da categoria' })).toHaveAttribute('href', '/pt/cultura/festivales/')
    await expect(header.getByRole('link', { name: 'Página do mercado' })).toHaveAttribute('href', '/pt/recursos/')
    await expect(header.getByRole('link', { name: 'Enlace exterior' })).toHaveAttribute('href', 'https://example.com/painel/')
    await expect(header.locator('img')).toHaveAttribute('alt', 'Logo PT alternativo alt')
    await expect.poll(() => header.locator('img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await expect(footer.getByRole('heading', { name: 'Rodapé publicado' })).toBeVisible()
    await expect(footer.getByText('Equipe publicada')).toBeVisible()
    await expect(footer.getByText('Rua publicada 42')).toBeVisible()
    await expect(footer.getByRole('link', { name: 'Política externa' })).toHaveAttribute('href', 'https://example.com/politica/')
    await expect(footer.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/5511998877665')
    await expect(footer.getByRole('link', { name: 'Instagram' })).toHaveAttribute('href', 'https://www.instagram.com/publicado/')
    await expect(footer.getByRole('link', { name: 'contato-publicado@example.test' })).toHaveAttribute('href', 'mailto:contato-publicado@example.test')
    await expect(footer.getByRole('link', { name: '+551130002345' })).toHaveAttribute('href', 'tel:+551130002345')
    await expect(publicPage).toHaveTitle('SEO publicado no painel PT')
    await expect(publicPage.locator('meta[name="description"]')).toHaveAttribute('content', 'Descrição publicada no painel')
    await expect(publicPage.locator('link[rel="icon"]')).toHaveAttribute('href', /brand=favicon/)
    await expect(publicPage.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
    await header.getByRole('link', { name: 'Eventos da categoria' }).click()
    await expect(publicPage.getByRole('heading', { name: 'Festivales', level: 1 })).toBeVisible()
    await header.getByRole('link', { name: 'Página do mercado' }).click()
    await expect(publicPage.getByRole('heading', { name: 'Página pt', level: 1 })).toBeVisible()
    expect(await chrome(publicPage, '/')).toEqual(en)
    expect(await chrome(publicPage, '/es/')).toEqual(es)
    expect((await publicPage.goto(new URL('/robots.txt', web).href))?.status()).toBe(200)
    expect((await publicPage.goto(new URL('/qa/pt/recursos/', web).href))?.status()).toBe(404)
  } finally { await publicPage.close() }
})
