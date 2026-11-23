import { test, expect, type Browser } from '@playwright/test'

async function mediaPanel(browser: Browser, role: string) {
  const page = await browser.newPage()
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill('ter10-' + role + '@example.test')
  await page.locator('input[name="password"]').fill('ter10-disposable-editorial-password')
  await page.getByRole('button',{name:'Login',exact:true}).click()
  await page.waitForURL('**/admin')
  await page.goto('/admin/medios')
  await page.getByRole('combobox', {name:'Sitio',exact:true}).selectOption('ter10-en')
  return page
}

test('publicación de un documento por tres operadores en el panel', async ({browser}) => {
  const editor = await mediaPanel(browser,'editor')
  const title = 'Documento de ensayo ' + Date.now()
  await editor.getByLabel('Título en el idioma del sitio').fill(title)
  await editor.getByLabel('Texto alternativo o descripción').fill('Documento sintético de prueba')
  await editor.getByLabel('Titular de derechos').fill('Equipo de prueba')
  await editor.getByLabel('Licencia',{exact:true}).fill('Solo pruebas')
  await editor.getByLabel('Evidencia del permiso').fill('Documento generado para esta prueba')
  // A document rendered from the CMS page contains live links, which the
  // conservative PDF admission policy intentionally rejects.
  const source = await browser.newPage()
  const pdf = await source.pdf()
  await source.close()
  await editor.locator('input[type=file]').setInputFiles({ name:'sample.pdf',mimeType:'application/pdf',buffer:pdf })
  await editor.getByRole('button',{name:'Crear borrador'}).click()
  const section = (page: typeof editor) => page.locator('section').filter({has:page.getByRole('heading',{name:title,exact:true})})
  await section(editor).getByRole('button',{name:'Enviar a revisión'}).click()
  await expect(editor.getByRole('main').getByRole('status')).toContainText('in-review')
  const reviewer = await mediaPanel(browser,'reviewer')
  await section(reviewer).getByRole('button',{name:'Aprobar'}).click()
  await expect(reviewer.getByRole('main').getByRole('status')).toContainText('approved')
  const publisher = await mediaPanel(browser,'publisher')
  await section(publisher).getByRole('button',{name:'Publicar'}).click()
  await expect(publisher.getByRole('main').getByRole('status')).toContainText('published')
  const link = section(publisher).getByRole('link',{name:'document'})
  await expect(link).toHaveAttribute('href',/^\/assets\/[\da-f-]+\/document$/)
  const download = await publisher.request.get((await link.getAttribute('href'))!)
  expect(download.status()).toBe(200)
  expect(download.headers()['content-disposition']).toContain('attachment')
  expect(await download.body()).toEqual(pdf)
  await Promise.all([editor.close(), reviewer.close(), publisher.close()])
})
