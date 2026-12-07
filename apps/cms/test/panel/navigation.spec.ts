import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { selectSite, waitForAdminShell } from './editorial-context'

/** TER-43 · Unidad 0: navegación jerárquica del panel. Comprueba comportamiento
 * real en el navegador (no la mera existencia de controles) sobre el fixture
 * desechable unificado: administrador global, editor de tres sitios y cuenta sin
 * permisos. La visibilidad de navegación nunca sustituye la autorización del
 * servidor; los casos de acceso denegado lo verifican por URL directa. */
test.skip(process.env.UNIFIED_E2E !== '1', 'Requiere el fixture desechable unificado (UNIFIED_E2E=1)')
test.describe.configure({ mode: 'serial' })

const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const ref = Date.now().toString(36)

async function authenticate(context: BrowserContext, role: string) {
  const response = await context.request.post('/api/users/login', { data: { email: `${prefix}-${role}@example.test`, password } })
  expect(response.status()).toBe(200)
}
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Módulos principales' })
const breadcrumbs = (page: Page) => page.getByRole('navigation', { name: 'Ruta de navegación' })
const crumbs = (page: Page) => breadcrumbs(page).getByRole('listitem')
const workspace = (page: Page) => page.getByTestId('editorial-workspace')
const unsaved = (page: Page) => page.getByRole('dialog', { name: 'Cambios sin guardar' })
async function openSidebar(page: Page) {
  const menu = page.getByRole('button', { name: 'Abrir Menú', exact: true })
  if (await menu.isVisible()) await menu.click()
}
/** Atrás del navegador sobre un formulario con cambios: Chromium cancela el
 * recorrido (Navigation API) y Playwright puede quedar esperando una navegación
 * que no debe ocurrir. Se acota esa espera y se comprueba el resultado real. */
async function guardedBack(page: Page) {
  await page.goBack({ timeout: 2000 }).catch(error => expect(error.message).toMatch(/Timeout|ERR_ABORTED|interrupted/))
}
/** Despliega un módulo del sidebar si está contraído (el control alterna). */
async function expand(page: Page, name: string) {
  const toggle = sidebar(page).getByRole('button', { name, exact: true })
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
}
/** Payload añade el idioma del contenido del sitio activo a la dirección. */
const listing = (query: string) => new RegExp('/admin/editorial\\?' + query + '(&locale=[a-z]{2})?$')
async function ready(page: Page) {
  await waitForAdminShell(page)
  if (new URL(page.url()).pathname === '/admin/editorial') await expect(workspace(page)).toHaveAttribute('data-ready', 'true')
}

test('el sidebar despliega módulos, marca el módulo y el submódulo activos y se maneja con teclado', async ({ context, page }) => {
  await authenticate(context, 'admin')
  await page.goto('/admin/editorial?modulo=paginas&estado=draft')
  await ready(page)
  await openSidebar(page)
  const nav = sidebar(page)
  await expect(nav.getByRole('button')).toHaveText(['Usuarios', 'Categorías', 'Páginas', 'Plantillas', 'Componentes', 'Configuración'])
  const pages = nav.getByRole('button', { name: 'Páginas', exact: true })
  await expect(pages).toHaveAttribute('aria-expanded', 'true')
  await expect(pages).toHaveAttribute('aria-current', 'true')
  await expect(nav.getByRole('link', { name: 'Borradores', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(nav.getByRole('link', { name: 'Todas las páginas', exact: true })).not.toHaveAttribute('aria-current', /.*/)
  // Los módulos no activos arrancan contraídos y sus submódulos no son alcanzables.
  const users = nav.getByRole('button', { name: 'Usuarios', exact: true })
  await expect(users).toHaveAttribute('aria-expanded', 'false')
  await expect(nav.getByRole('link', { name: 'Todos los usuarios', exact: true })).toHaveCount(0)
  // Teclado: Enter despliega, Tab llega al primer submódulo con foco visible, Espacio contrae.
  await users.focus()
  await page.keyboard.press('Enter')
  await expect(users).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Tab')
  const allUsers = nav.getByRole('link', { name: 'Todos los usuarios', exact: true })
  await expect(allUsers).toBeFocused()
  expect(await allUsers.evaluate(element => getComputedStyle(element).outlineStyle)).not.toBe('none')
  await users.focus()
  await page.keyboard.press('Space')
  await expect(users).toHaveAttribute('aria-expanded', 'false')
  await expect(allUsers).toHaveCount(0)
  // El módulo activo se contrae y se vuelve a desplegar sin perder el estado activo.
  await pages.click()
  await expect(pages).toHaveAttribute('aria-expanded', 'false')
  await pages.click()
  await expect(nav.getByRole('link', { name: 'Borradores', exact: true })).toHaveAttribute('aria-current', 'page')
  // Recarga: el módulo activo vuelve a abrirse con el mismo submódulo activo.
  await page.reload()
  await ready(page)
  await openSidebar(page)
  await expect(sidebar(page).getByRole('button', { name: 'Páginas', exact: true })).toHaveAttribute('aria-expanded', 'true')
  await expect(sidebar(page).getByRole('link', { name: 'Borradores', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(crumbs(page)).toHaveText(['Inicio', 'Páginas', 'Borradores'])
})

test('breadcrumbs, regreso contextual, URL directa, recarga y atrás/adelante en colecciones y en el espacio editorial', async ({ context, page }) => {
  await authenticate(context, 'admin')
  const me = await (await context.request.get('/api/users/me')).json() as { user: { id: number } }
  // Registro de colección abierto por URL directa: el regreso conduce a su listado autorizado.
  await page.goto(`/admin/collections/users/${me.user.id}`)
  await waitForAdminShell(page)
  await expect(crumbs(page)).toHaveText(['Inicio', 'Usuarios', 'Todos los usuarios', `${prefix}-admin@example.test`])
  await expect(crumbs(page).last()).toHaveAttribute('aria-current', 'page')
  const back = page.getByTestId('context-back')
  await expect(back).toHaveAccessibleName('Volver a Todos los usuarios')
  await back.click()
  // La lista de Payload añade sus propios parámetros (depth, limit) a la dirección.
  await expect(page).toHaveURL(/\/admin\/collections\/users(\?|$)/)
  await expect(crumbs(page)).toHaveText(['Inicio', 'Usuarios', 'Todos los usuarios'])
  await expect(page.getByTestId('context-back')).toHaveAccessibleName('Volver a Usuarios')
  // Las vistas de Usuarios están separadas: consulta y auditoría tienen ruta propia.
  await page.goto('/admin/personas/consulta')
  await expect(crumbs(page)).toHaveText(['Inicio', 'Usuarios', 'Consultar permisos'])
  await expect(page.getByRole('button', { name: 'Consultar permisos' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Cambios recientes de acceso' })).toHaveCount(0)
  await page.goto('/admin/personas/auditoria')
  await expect(crumbs(page)).toHaveText(['Inicio', 'Usuarios', 'Auditoría de accesos'])
  await expect(page.getByRole('region', { name: 'Cambios recientes de acceso' })).toBeVisible()
  await page.goto('/admin/componentes?vista=uso')
  await expect(crumbs(page)).toHaveText(['Inicio', 'Componentes', 'Uso y dependencias'])
  await expect(page.getByRole('heading', { level: 1, name: 'Uso y dependencias' })).toBeVisible()

  // Espacio editorial: el registro guardado queda en la URL y se recupera al recargar.
  await page.goto('/admin')
  await selectSite(page, 'illapa-es')
  await page.goto('/admin/editorial?modulo=categorias&vista=nuevo')
  await ready(page)
  await expect(crumbs(page)).toHaveText(['Inicio', 'Categorías', 'Crear categoría'])
  const title = 'Categoría navegación ' + ref
  await page.locator('[id="title"]').fill(title)
  await page.locator('[id="slug"]').fill('nav-' + ref)
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible()
  await expect(page).toHaveURL(/[?&]id=\d+/)
  const recordURL = page.url()
  const id = new URL(recordURL).searchParams.get('id')!
  await expect(crumbs(page)).toHaveText(['Inicio', 'Categorías', 'Todas las categorías', title])
  await page.reload()
  await ready(page)
  await expect(workspace(page)).toHaveAttribute('data-document-id', id)
  await expect(page.locator('[id="title"]')).toHaveValue(title)
  await expect(crumbs(page)).toHaveText(['Inicio', 'Categorías', 'Todas las categorías', title])
  // Regreso contextual: del registro a su listado, nunca history.back() ciego.
  await page.getByTestId('context-back').click()
  await expect(page).toHaveURL(listing('modulo=categorias'))
  await ready(page)
  await expect(workspace(page)).toHaveAttribute('data-document-id', '')
  // Atrás y adelante restauran el registro y el listado con sus datos.
  await page.goBack()
  await expect(page).toHaveURL(recordURL)
  await ready(page)
  await expect(workspace(page)).toHaveAttribute('data-document-id', id)
  await expect(page.locator('[id="title"]')).toHaveValue(title)
  await page.goForward()
  await expect(page).toHaveURL(listing('modulo=categorias'))
  await ready(page)
  await expect(workspace(page)).toHaveAttribute('data-document-id', '')
  // Selección de submódulos del sidebar y atrás/adelante coherentes con el estado activo.
  await openSidebar(page)
  await sidebar(page).getByRole('link', { name: 'Etiquetas', exact: true }).click()
  await expect(page).toHaveURL(listing('modulo=categorias&coleccion=tags'))
  await ready(page)
  await expect(workspace(page)).toHaveAttribute('data-collection', 'tags')
  await expect(sidebar(page).getByRole('link', { name: 'Etiquetas', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.goBack()
  await ready(page)
  await expect(workspace(page)).toHaveAttribute('data-collection', 'categories')
  await expect(sidebar(page).getByRole('link', { name: 'Todas las categorías', exact: true })).toHaveAttribute('aria-current', 'page')

  // Cambiar de sitio con un registro abierto lleva al listado del módulo en el sitio nuevo.
  await page.goto(recordURL)
  await ready(page)
  await expect(workspace(page)).toHaveAttribute('data-document-id', id)
  await selectSite(page, 'illapa-pt')
  await expect(page).toHaveURL(listing('modulo=categorias'))
  await ready(page)
  await expect(workspace(page)).toHaveAttribute('data-site-id', 'illapa-pt')
  await expect(workspace(page)).toHaveAttribute('data-document-id', '')
})

test('los cambios sin guardar se protegen ante sidebar, breadcrumbs, regreso, atrás, recarga y cambio de sitio', async ({ context, page }) => {
  await authenticate(context, 'editor')
  await page.goto('/admin')
  await selectSite(page, 'illapa-es')
  await page.goto('/admin/editorial?modulo=paginas')
  await ready(page)
  // Navegación dentro del panel (misma página): atrás es un recorrido interno que la guardia intercepta.
  await openSidebar(page)
  await expand(page, 'Categorías')
  await sidebar(page).getByRole('link', { name: 'Crear categoría', exact: true }).click()
  await expect(page).toHaveURL(listing('modulo=categorias&vista=nuevo'))
  await ready(page)
  await expect(crumbs(page)).toHaveText(['Inicio', 'Categorías', 'Crear categoría'])
  const startURL = page.url()
  const title = page.locator('[id="title"]')
  await title.fill('Borrador sin guardar ' + ref)
  await expect(page.getByLabel('Estado del documento').getByText('Cambios sin guardar', { exact: true })).toBeVisible()
  const stays = async () => {
    await expect(unsaved(page)).toBeVisible()
    await unsaved(page).getByRole('button', { name: 'Continuar editando', exact: true }).click()
    await expect(unsaved(page)).toBeHidden()
    await expect(page).toHaveURL(startURL)
    await expect(title).toHaveValue('Borrador sin guardar ' + ref)
  }
  await expand(page, 'Páginas')
  await sidebar(page).getByRole('link', { name: 'Borradores', exact: true }).click()
  await stays()
  await breadcrumbs(page).getByRole('link', { name: 'Inicio', exact: true }).click()
  await stays()
  await page.getByTestId('context-back').click()
  await stays()
  await guardedBack(page)
  await stays()
  const unload = page.waitForEvent('dialog')
  const reloading = page.reload({ timeout: 2000 }).catch(error => {
    expect(error.message).toMatch(/Timeout|ERR_ABORTED|interrupted/)
  })
  const confirmation = await unload
  expect(confirmation.type()).toBe('beforeunload')
  await confirmation.dismiss(); await reloading
  await expect(title).toHaveValue('Borrador sin guardar ' + ref)
  const confirming = page.waitForEvent('dialog')
  const selecting = page.locator('[data-testid="site-selector"]:visible').first().selectOption('illapa-en')
  const siteConfirmation = await confirming
  expect(siteConfirmation.type()).toBe('confirm')
  await siteConfirmation.dismiss(); await selecting
  await expect(page.locator('[data-testid="site-selector"]:visible').first()).toHaveValue('illapa-es')
  await expect(title).toHaveValue('Borrador sin guardar ' + ref)
  // Descartar es una decisión explícita y entonces la navegación continúa.
  await sidebar(page).getByRole('link', { name: 'Borradores', exact: true }).click()
  await unsaved(page).getByRole('button', { name: 'Descartar y continuar', exact: true }).click()
  await expect(page).toHaveURL(listing('modulo=paginas&estado=draft'))
  await ready(page)
  await expect(sidebar(page).getByRole('link', { name: 'Borradores', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('la navegación no amplía permisos: módulos ausentes y acceso denegado por URL directa', async ({ browser }) => {
  const editorContext = await browser.newContext()
  const outsiderContext = await browser.newContext()
  try {
    const editor = await editorContext.newPage()
    await authenticate(editorContext, 'editor')
    await editor.goto('/admin')
    await waitForAdminShell(editor)
    await openSidebar(editor)
    await expect(sidebar(editor).getByRole('button')).toHaveText(['Categorías', 'Páginas', 'Componentes', 'Configuración'])
    await expect(editor.getByRole('main').getByRole('link', { name: 'Todos los usuarios' })).toHaveCount(0)
    for (const path of ['/admin/personas/consulta', '/admin/personas/auditoria']) {
      await editor.goto(path)
      await expect(editor.getByRole('main')).toContainText('No tiene acceso')
      await expect(editor.getByRole('button', { name: 'Consultar permisos' })).toHaveCount(0)
      await expect(editor.getByRole('region', { name: 'Cambios recientes de acceso' })).toHaveCount(0)
    }
    await editor.goto('/admin/componentes?vista=uso')
    await expect(editor.getByRole('main')).toContainText('No tiene acceso')
    await editor.goto('/admin/plantillas')
    await expect(editor.locator('.editorial-message--error')).toContainText('Sin autoridad global sobre plantillas')
    // Un registro ajeno abierto por URL directa no ofrece enlaces a destinos no autorizados.
    await editor.goto('/admin/collections/users/1')
    await expect(breadcrumbs(editor).getByRole('link')).toHaveText(['Inicio'])

    const outsider = await outsiderContext.newPage()
    await authenticate(outsiderContext, 'outsider')
    await outsider.goto('/admin')
    await expect(sidebar(outsider)).toHaveCount(0)
    await outsider.goto('/admin/personas/auditoria')
    await expect(outsider.getByRole('main')).toContainText('No tiene acceso')
    // Sesión revocada: el panel vuelve al inicio de sesión al navegar.
    expect((await outsiderContext.request.post('/api/users/logout')).status()).toBe(200)
    await outsider.goto('/admin/editorial?modulo=paginas')
    await expect(outsider).toHaveURL(/\/admin\/login/)
  } finally {
    await editorContext.close(); await outsiderContext.close()
  }
})
