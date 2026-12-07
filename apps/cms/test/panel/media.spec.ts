import { test, expect, type Browser } from '@playwright/test'
import { selectSite, waitForAdminShell } from './editorial-context'

async function reloadMediaPanel(page: import('@playwright/test').Page) {
  await page.reload()
  await waitForAdminShell(page)
  await expect(page.getByRole('combobox', { name: 'Sitio', exact: true })).toHaveValue('ter10-en')
}

async function mediaPanel(browser: Browser, role: string) {
  const page = await browser.newPage()
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill('ter10-' + role + '@example.test')
  await page.locator('input[name="password"]').fill('ter10-disposable-editorial-password')
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click()
  await page.waitForURL('**/admin')
  await selectSite(page, 'ter10-en')
  await page.goto('/admin/medios')
  await waitForAdminShell(page)
  await expect(page.getByRole('combobox', {name:'Sitio',exact:true})).toHaveValue('ter10-en')
  return page
}

test('publicación de un documento por tres operadores en el panel', async ({browser}) => {
  const editor = await mediaPanel(browser,'editor')
  let title = 'Documento de ensayo ' + Date.now()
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
  await section(reviewer).getByRole('button',{name:'Devolver'}).click()
  await expect(reviewer.getByRole('main').getByRole('status')).toContainText('returned')
  await reloadMediaPanel(editor)
  await section(editor).getByRole('button',{name:'Corregir con una nueva revisión'}).click()
  await expect(editor.getByLabel('Título en el idioma del sitio')).toHaveValue(title)
  title += ' corregido'
  await editor.getByLabel('Título en el idioma del sitio').fill(title)
  await editor.locator('input[type=file]').setInputFiles({name:'corrected.pdf', mimeType:'application/pdf',buffer:pdf})
  await editor.getByRole('button',{name:'Crear borrador'}).click()
  await section(editor).getByRole('button',{name:'Enviar a revisión'}).click()
  await expect(editor.getByRole('main').getByRole('status')).toContainText('in-review')
  await reloadMediaPanel(reviewer)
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
  const url = (await link.getAttribute('href'))!
  await section(publisher).getByLabel('Motivo de retirada').fill('Permiso finalizado')
  await section(publisher).getByRole('button',{name:'Retirar publicación'}).click()
  await expect(publisher.getByRole('main').getByRole('status')).toContainText('withdrawn')
  expect((await publisher.request.head(url)).status()).toBe(404)
  await reloadMediaPanel(publisher)
  await expect(section(publisher)).toContainText('Retirado: Permiso finalizado')
  await expect(section(publisher).getByRole('button',{name:'Retirar publicación'})).toHaveCount(0)
  await Promise.all([editor.close(), reviewer.close(), publisher.close()])
})
