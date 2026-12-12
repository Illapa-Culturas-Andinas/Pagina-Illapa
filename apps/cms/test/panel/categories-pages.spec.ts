import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { selectSite, waitForAdminShell } from './editorial-context'

/** Corrección funcional 07-12-2026 · Unidad A (TER-37/38/43), escenarios C y D
 * del mandato, en el navegador real contra el CMS como illapa_app y el fixture
 * desechable unificado (UNIFIED_E2E=1). Comprueba comportamiento observable:
 * listados al entrar, árbol de categorías, rutas derivadas, ciclos, padres de
 * otro sitio, ausencia del perfil sugerido, composición de páginas libres y
 * vinculadas, persistencia tras abandonar, volver y recargar, API pública y una
 * página publicada con un borrador posterior.
 *
 * HU-01 (RF-04): «Ver» abre la página publicada, renderizada por la web del
 * sitio, en un panel del CMS y junto al formulario del editor. Necesita la web
 * en marcha (WEB_QA_URL): la URL del frontend solo se guarda tras comprobarla. */
test.skip(process.env.UNIFIED_E2E !== '1', 'Requiere el fixture desechable unificado (UNIFIED_E2E=1)')
test.describe.configure({ mode: 'serial' })

const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const origin = new URL(process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3001').origin
const ref = Date.now().toString(36)
const root = { title: `Raíz ${ref}`, slug: `raiz-${ref}` }
const child = { title: `Hija ${ref}`, slug: `hija-${ref}` }
const free = { title: `Libre ${ref}`, slug: `libre-${ref}` }
const linked = { title: `Vinculada ${ref}`, slug: `vinculada-${ref}` }
const templateTitle = `Ficha ${ref}`
const webBase = (process.env.WEB_QA_URL ?? '').replace(/\/$/, '')
const english = { title: `English ${ref}`, slug: `english-${ref}` }
const portuguese = { title: `Sem web ${ref}`, slug: `sem-web-${ref}` }
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
let rootId = '', childId = '', freeId = ''

let context: BrowserContext, page: Page
test.beforeAll(async ({ browser }) => {
  context = await browser.newContext()
  expect((await context.request.post('/api/users/login', { data: { email: `${prefix}-admin@example.test`, password } })).status()).toBe(200)
  page = await context.newPage()
  await page.goto('/admin')
  await selectSite(page, 'illapa-es')
})
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) {
    const path = info.outputPath('categories-pages-failure.png')
    await page.screenshot({ path, fullPage: true }).then(() => info.attach('failure', { path, contentType: 'image/png' })).catch(() => {})
  }
})
test.afterAll(async () => { await context.close() })

const workspace = () => page.getByTestId('editorial-workspace')
const section = (name: string) => page.getByRole('navigation', { name: 'Secciones editoriales' }).getByRole('button', { name, exact: true }).click()
async function ready() {
  await waitForAdminShell(page)
  await expect(workspace()).toHaveAttribute('data-ready', 'true')
}
async function save(state = 'draft') {
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(new RegExp(`Operación completada: ${state}`))).toBeVisible({ timeout: 30000 })
  await ready()
}
async function publishDirect() {
  await section('Publicación')
  await page.getByRole('button', { name: 'Publicar directamente', exact: true }).click()
  await expect(page.getByText(/Operación completada: published/)).toBeVisible({ timeout: 30000 })
  await ready()
}
const command = (collection: string, data: object) => page.request.post(`/api/${collection}/editorial`, { data, headers: { Origin: origin } })
const version = async (collection: string, id: string) => {
  const response = await page.request.get(`/api/editorial/workspace?siteId=illapa-es&collection=${collection}&id=${id}`)
  expect(response.status()).toBe(200)
  return ((await response.json()).resources as { document_id: string; version_id: string }[]).find(row => row.document_id === id)!.version_id
}
const node = (id: string) => page.locator(`[data-testid="category-node"][data-category-id="${id}"]`)

test('C · el módulo Categorías abre el listado jerárquico; raíz y subcategoría se crean desde la UI con rutas derivadas', async () => {
  await page.goto('/admin/editorial?modulo=categorias')
  await ready()
  await expect(page.getByTestId('category-listing')).toBeVisible()
  await expect(page.locator('[id="title"]'), 'entrar al módulo no abre un formulario').toHaveCount(0)
  await page.getByRole('link', { name: 'Crear categoría raíz', exact: true }).click()
  await expect(page).toHaveURL(/vista=nuevo/)
  await ready()
  // El padre está en la sección principal, con explicación raíz/subcategoría.
  const parent = page.getByLabel('Categoría padre', { exact: true })
  await expect(parent).toBeVisible()
  await expect(parent).toHaveValue('')
  await expect(page.getByTestId('parent-explanation')).toContainText('categoría raíz')
  await expect(page.getByTestId('parent-explanation')).toContainText('subcategoría')
  // El perfil sugerido ya no existe en el formulario.
  await expect(workspace()).not.toContainText('Perfil sugerido')
  await expect(page.locator('[id="defaultProfile"]')).toHaveCount(0)
  await page.locator('[id="title"]').fill(root.title)
  await page.locator('[id="slug"]').fill(root.slug)
  await expect(page.getByTestId('category-route')).toContainText(`/${root.slug}/`)
  await save()
  rootId = new URL(page.url()).searchParams.get('id') ?? ''
  expect(rootId).toMatch(/^\d+$/)
  await publishDirect()

  // Subcategoría desde la acción del árbol: el padre llega preseleccionado.
  await page.getByTestId('context-back').click()
  await expect(page).toHaveURL(/modulo=categorias(&locale=[a-z]{2})?$/)
  await ready()
  await node(rootId).getByRole('link', { name: `Crear subcategoría de ${root.title}`, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`vista=nuevo.*padre=${rootId}|padre=${rootId}.*vista=nuevo`))
  await ready()
  await expect(page.getByLabel('Categoría padre', { exact: true })).toHaveValue(rootId)
  await page.locator('[id="title"]').fill(child.title)
  await page.locator('[id="slug"]').fill(child.slug)
  await expect(page.getByTestId('category-route')).toContainText(`/${root.slug}/${child.slug}/`)
  await save()
  childId = new URL(page.url()).searchParams.get('id') ?? ''
  await publishDirect()

  // Árbol: expandir y contraer, hija con su ruta, búsqueda y persistencia tras recargar.
  await page.goto('/admin/editorial?modulo=categorias')
  await ready()
  const toggle = node(rootId).getByRole('button', { name: `Expandir ${root.title}`, exact: true })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('link', { name: child.title, exact: true })).toHaveCount(0)
  await toggle.click()
  await expect(node(rootId).getByRole('button', { name: `Contraer ${root.title}`, exact: true })).toHaveAttribute('aria-expanded', 'true')
  await expect(node(childId)).toContainText(`/${root.slug}/${child.slug}/`)
  await node(rootId).getByRole('button', { name: `Contraer ${root.title}`, exact: true }).click()
  await expect(page.getByRole('link', { name: child.title, exact: true })).toHaveCount(0)
  await page.getByRole('searchbox', { name: 'Buscar categorías', exact: true }).fill(child.slug)
  await page.getByRole('button', { name: 'Buscar', exact: true }).click()
  await expect(page.getByRole('link', { name: child.title, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: root.title, exact: true }), 'el ancestro de una coincidencia se muestra').toBeVisible()
  await page.reload()
  await ready()
  await expect(page.getByRole('searchbox', { name: 'Buscar categorías', exact: true })).toHaveValue(child.slug)
  await expect(page.getByRole('link', { name: child.title, exact: true })).toBeVisible()

  // Dependencias visibles en la ficha y en el árbol.
  await page.getByRole('link', { name: root.title, exact: true }).click()
  await ready()
  await expect(page.locator('[id="title"]')).toHaveValue(root.title)
  await section('Historial y dependencias')
  await expect(page.getByTestId('category-dependencies')).toContainText(child.title)
})

test('C · ciclos, padres de otro sitio, rutas publicadas protegidas y categorías independientes por mercado', async () => {
  // La ficha nunca ofrece la propia categoría ni sus descendientes como padre.
  await page.goto(`/admin/editorial?modulo=categorias&id=${rootId}`)
  await ready()
  const parent = page.getByLabel('Categoría padre', { exact: true })
  await expect(parent).toBeEnabled()
  const options = await parent.locator('option').evaluateAll(list => list.map(option => (option as HTMLOptionElement).value))
  expect(options).not.toContain(rootId)
  expect(options).not.toContain(childId)
  // El servidor rechaza el ciclo aunque se fuerce por API.
  const cycle = await command('categories', { action: 'edit', id: rootId, expectedVersion: await version('categories', rootId), content: { parent: Number(childId) } })
  expect(cycle.status()).toBe(400)
  expect(await cycle.json()).toMatchObject({ errors: [{ message: 'La jerarquía contiene un ciclo' }] })
  // Una categoría de otro sitio no puede ser padre.
  const pt = await context.browser()!.newContext()
  try {
    expect((await pt.request.post('/api/users/login', { data: { email: `${prefix}-admin@example.test`, password } })).status()).toBe(200)
    expect((await pt.request.post('/api/editorial/active-site', { data: { siteId: 'illapa-pt' }, headers: { Origin: origin } })).status()).toBe(200)
    const created = await pt.request.post('/api/categories/editorial', { data: { action: 'create', siteId: 'illapa-pt', content: { title: `Externa ${ref}`, slug: `externa-${ref}` } }, headers: { Origin: origin } })
    expect(created.status()).toBe(200)
    const foreign = (await created.json()).id as string
    const crossed = await command('categories', { action: 'edit', id: childId, expectedVersion: await version('categories', childId), content: { parent: Number(foreign) } })
    expect([400, 403, 409]).toContain(crossed.status())
    // Mercados independientes: el árbol de PT no contiene las categorías de ES.
    const ptTree = await (await pt.request.get('/api/editorial/workspace?siteId=illapa-pt&collection=categories&mode=list')).json() as { terms: { rows: { title: string }[] } }
    expect(ptTree.terms.rows.map(row => row.title)).toContain(`Externa ${ref}`)
    expect(ptTree.terms.rows.map(row => row.title)).not.toContain(root.title)
  } finally { await pt.close() }
  await page.goto('/admin/editorial?modulo=categorias')
  await ready()
  await expect(page.getByRole('link', { name: `Externa ${ref}`, exact: true })).toHaveCount(0)
})

test('D · el módulo Páginas abre el listado; una página libre se compone, guarda, abandona, recupera y recarga', async () => {
  await page.goto('/admin/editorial?modulo=paginas')
  await ready()
  const table = page.getByRole('table', { name: 'Páginas del sitio' })
  await expect(table).toBeVisible()
  await expect(table.getByRole('columnheader')).toHaveText(['Título', 'Ruta', 'Categoría principal', 'Plantilla', 'Estado', 'Modificada', 'Acciones'])
  await expect(page.locator('[id="title"]'), 'entrar al módulo no abre un formulario').toHaveCount(0)
  await page.getByTestId('page-listing').getByRole('link', { name: 'Crear página', exact: true }).click()
  await expect(page).toHaveURL(/modulo=paginas.*vista=nuevo/)
  await ready()
  await expect(page.getByRole('navigation', { name: 'Secciones editoriales' }).getByRole('button')).toHaveText(
    ['Información general', 'Composición y componentes', 'SEO y relaciones', 'Publicación', 'Historial y dependencias'])
  await page.locator('[id="title"]').fill(free.title)
  await page.locator('[id="summary"]').fill('Resumen de la página libre')
  await page.locator('[id="body"]').fill('Introducción de la página libre')
  await page.locator('[id="slug"]').fill(free.slug)
  await page.locator('[id="primaryCategory"]').selectOption({ label: `Categorías: ${child.title}` })
  await section('Composición y componentes')
  await expect(page.locator('#template')).toHaveValue('')
  await page.getByRole('button', { name: 'Añadir Encabezado', exact: true }).click()
  await page.locator('[id="sections.0.text"]').fill(`Encabezado ${ref}`)
  await page.getByRole('button', { name: 'Añadir Preguntas frecuentes', exact: true }).click()
  await page.getByRole('button', { name: 'Añadir Preguntas', exact: true }).click()
  await page.locator('[id="sections.1.items.0.question"]').fill(`¿Pregunta ${ref}?`)
  await page.locator('[id="sections.1.items.0.answer"]').fill('Respuesta sintética')
  await page.getByRole('button', { name: 'Añadir Texto enriquecido', exact: true }).click()
  await page.locator('[id="sections.2.body"]').fill('Texto oculto en esta página')
  // Composición visible: posición, tipo, origen y visibilidad por componente.
  const cards = page.getByTestId('component-card')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(0)).toContainText('Posición 1')
  await expect(cards.nth(0)).toContainText('Encabezado')
  await expect(cards.nth(0)).toContainText('Local')
  await expect(cards.nth(0)).toContainText('Visible')
  await page.locator('[id="sections.2.hidden"]').check()
  await expect(cards.nth(2)).toHaveAttribute('data-visibility', 'hidden')
  await expect(cards.nth(2)).toContainText('Oculto en esta página')
  // Reordenar con controles accesibles: la FAQ sube a la primera posición y conserva el foco.
  await page.getByRole('button', { name: 'Subir 2 Preguntas frecuentes', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Bajar 1 Preguntas frecuentes', exact: true })).toBeFocused()
  await expect(cards.nth(0)).toContainText('Preguntas frecuentes')
  // Contraer y expandir un componente conserva sus datos.
  await page.getByRole('button', { name: 'Contraer 2 Encabezado', exact: true }).click()
  await expect(page.locator('[id="sections.1.text"]')).toBeHidden()
  await page.getByRole('button', { name: 'Expandir 2 Encabezado', exact: true }).click()
  await expect(page.locator('[id="sections.1.text"]')).toHaveValue(`Encabezado ${ref}`)
  await section('SEO y relaciones')
  await page.locator('[id="seo.title"]').fill(free.title)
  await page.locator('[id="seo.description"]').fill('Descripción sintética')
  await page.locator('[id="seo.indexIntent"]').selectOption('noindex')
  await save()
  freeId = new URL(page.url()).searchParams.get('id') ?? ''
  await section('Información general')
  await expect(page.getByTestId('derived-route')).toContainText(`/${root.slug}/${child.slug}/${free.slug}/`)

  // Abandonar al listado, volver a la página y recargar: todo persiste en orden.
  await page.getByTestId('context-back').click()
  await ready()
  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: free.title, exact: true }) })
  await expect(row).toContainText(`/${root.slug}/${child.slug}/${free.slug}/`)
  await expect(row).toContainText(child.title)
  await expect(row).toContainText('Libre')
  await expect(row).toContainText('Borrador')
  await row.getByRole('link', { name: free.title, exact: true }).click()
  await ready()
  await expect(page.locator('[id="title"]')).toHaveValue(free.title)
  await section('Composición y componentes')
  await expect(page.locator('[id="sections.0.items.0.question"]')).toHaveValue(`¿Pregunta ${ref}?`)
  await expect(page.locator('[id="sections.1.text"]')).toHaveValue(`Encabezado ${ref}`)
  await expect(page.locator('[id="sections.2.hidden"]')).toBeChecked()
  await page.reload()
  await ready()
  await expect(page.locator('[id="title"]')).toHaveValue(free.title)
  await section('Composición y componentes')
  await expect(page.locator('[id="sections.1.text"]')).toHaveValue(`Encabezado ${ref}`)
})

test('D · publicada con borrador posterior: listado, filtros y API pública solo con la versión autorizada', async () => {
  await page.goto(`/admin/editorial?modulo=paginas&id=${freeId}`)
  await ready()
  await publishDirect()
  const route = `/${root.slug}/${child.slug}/${free.slug}/`
  const read = async () => {
    const response = await page.request.get(`/public/v2/page?siteId=illapa-es&pathname=${encodeURIComponent(route)}`)
    expect(response.status()).toBe(200)
    return response.json() as Promise<{ title: string; components: { type: string }[] }>
  }
  const published = await read()
  expect(published.components.map(component => component.type)).toEqual(['rich-text', 'faq', 'heading'])
  expect(JSON.stringify(published.components), 'el componente oculto no se publica').not.toContain('Texto oculto en esta página')
  await section('Información general')
  await page.locator('[id="title"]').fill(`${free.title} (borrador)`)
  await save()
  expect((await read()).title, 'un borrador posterior no cambia la API pública').toBe(free.title)
  await page.goto('/admin/editorial?modulo=paginas&estado=published')
  await ready()
  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: `${free.title} (borrador)`, exact: true }) })
  await expect(row).toContainText('Borrador')
  await expect(row).toContainText('Publicada')
  await page.goto('/admin/editorial?modulo=paginas&estado=draft')
  await ready()
  await expect(page.getByRole('link', { name: `${free.title} (borrador)`, exact: true })).toBeVisible()
  await page.goto('/admin/editorial?modulo=paginas&estado=in-review')
  await ready()
  await expect(page.getByRole('link', { name: `${free.title} (borrador)`, exact: true })).toHaveCount(0)
  // TER-38: con una página publicada debajo, el slug de la categoría raíz queda protegido.
  await page.goto(`/admin/editorial?modulo=categorias&id=${rootId}`)
  await ready()
  await page.locator('[id="slug"]').fill(`${root.slug}-movida`)
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(workspace().getByRole('alert')).toContainText('páginas publicadas')
  await expect(page.locator('[id="slug"]'), 'el formulario conserva el cambio rechazado').toHaveValue(`${root.slug}-movida`)
  await page.getByRole('button', { name: 'Recargar versión guardada', exact: true }).click()
  await page.getByRole('dialog', { name: 'Cambios sin guardar' }).getByRole('button', { name: 'Descartar y continuar', exact: true }).click()
  await ready()
  await expect(page.locator('[id="slug"]')).toHaveValue(root.slug)
  // Búsqueda y filtro de categoría persisten en la URL y sobreviven a la recarga.
  await page.goto('/admin/editorial?modulo=paginas')
  await ready()
  await page.getByRole('searchbox', { name: 'Buscar páginas', exact: true }).fill(free.slug)
  await page.getByRole('button', { name: 'Buscar', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`q=${free.slug}`))
  await page.reload()
  await ready()
  await expect(page.getByRole('searchbox', { name: 'Buscar páginas', exact: true })).toHaveValue(free.slug)
  await expect(page.getByRole('table', { name: 'Páginas del sitio' }).getByRole('row')).toHaveCount(2)
})

test('D · página vinculada a una plantilla publicada: componentes heredados y cambio de perfil con advertencia', async () => {
  // Plantilla global publicada por la vía autorizada (administración global).
  const created = await page.request.post('/api/templates/command', { headers: { Origin: origin },
    data: { action: 'create', content: { title: templateTitle, mode: 'flexible', slots: [{ type: 'heading', label: 'Título de la ficha' }, { type: 'faq', label: 'Dudas' }] } } })
  expect(created.status()).toBe(200)
  const template = await created.json() as { id: string; revision: number }
  const impact = (await (await page.request.get(`/api/templates/workspace?id=${template.id}`)).json()).selected.impact.hash
  expect((await page.request.post('/api/templates/command', { headers: { Origin: origin },
    data: { action: 'publish', id: template.id, expectedRevision: template.revision, direct: true, impactHash: impact } })).status()).toBe(200)

  await page.goto('/admin/editorial?modulo=paginas&vista=nuevo')
  await ready()
  await page.locator('[id="title"]').fill(linked.title)
  await page.locator('[id="slug"]').fill(linked.slug)
  // Cambio de perfil con datos especializados: advertencia y confirmación explícitas.
  await page.locator('#page-profile').selectOption({ label: 'Artículo' })
  await section('Datos especializados')
  await page.locator('[id="profileData.authorName"]').fill('Redacción sintética')
  await section('Información general')
  await page.locator('#page-profile').selectOption({ label: 'Página genérica' })
  const warning = page.getByRole('alertdialog', { name: 'Cambiar el perfil de datos' })
  await expect(warning).toContainText('Artículo')
  await warning.getByRole('button', { name: 'Mantener el perfil actual', exact: true }).click()
  await expect(page.locator('#page-profile')).toHaveValue('article')
  await section('Datos especializados')
  await expect(page.locator('[id="profileData.authorName"]')).toHaveValue('Redacción sintética')
  await section('Información general')
  await page.locator('#page-profile').selectOption({ label: 'Página genérica' })
  await page.getByRole('alertdialog', { name: 'Cambiar el perfil de datos' }).getByRole('button', { name: 'Cambiar y vaciar los datos', exact: true }).click()
  await expect(page.locator('#page-profile')).toHaveValue('generic')
  await expect(page.getByRole('navigation', { name: 'Secciones editoriales' }).getByRole('button', { name: 'Datos especializados', exact: true })).toHaveCount(0)

  await section('Composición y componentes')
  const value = await page.locator('#template option', { hasText: templateTitle }).first().getAttribute('value')
  await page.locator('#template').selectOption(value!)
  await page.getByRole('button', { name: 'Activar Título de la ficha', exact: true }).click()
  await page.locator('[id="sections.0.text"]').fill(`Título vinculado ${ref}`)
  const inherited = page.getByTestId('component-card').filter({ hasText: 'Título de la ficha' })
  await expect(inherited).toHaveAttribute('data-origin', 'template')
  await expect(inherited).toContainText('Heredado de la plantilla')
  await expect(page.getByTestId('component-card').filter({ hasText: 'Dudas' })).toContainText('Sin contenido')
  await page.locator('#composition-add-type').selectOption('heading')
  await page.locator('#composition-add-position').selectOption({ label: 'Después de «Título de la ficha»' })
  await page.getByRole('button', { name: 'Añadir componente local', exact: true }).click()
  await page.locator('[id="sections.1.text"]').fill(`Local ${ref}`)
  await expect(page.getByTestId('effective-order').locator('li')).toHaveText(['Título de la ficha (plantilla)', 'Encabezado (local)'])
  await section('SEO y relaciones')
  await page.locator('[id="seo.title"]').fill(linked.title)
  await page.locator('[id="seo.description"]').fill('Descripción sintética')
  await page.locator('[id="seo.indexIntent"]').selectOption('noindex')
  await save()
  await page.reload()
  await ready()
  await section('Composición y componentes')
  await expect(page.locator('#template')).toHaveValue(value!)
  await expect(page.locator('[id="sections.0.text"]')).toHaveValue(`Título vinculado ${ref}`)
  await expect(page.locator('[id="sections.1.text"]')).toHaveValue(`Local ${ref}`)
  await page.goto('/admin/editorial?modulo=paginas&modalidad=plantilla')
  await ready()
  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: linked.title, exact: true }) })
  await expect(row).toContainText(templateTitle)
})

test.describe('HU-01 · ver la página publicada desde el CMS', () => {
  test.skip(!webBase, 'Requiere la web del sitio en marcha (WEB_QA_URL)')
  let editorContext: BrowserContext, editor: Page
  const editorReady = async () => {
    await waitForAdminShell(editor)
    await expect(editor.getByTestId('editorial-workspace')).toHaveAttribute('data-ready', 'true')
  }
  const listing = async (siteId: string, query = '') => {
    await editor.goto('/admin')
    await selectSite(editor, siteId)
    await editor.goto('/admin/editorial?modulo=paginas' + query)
    await editorReady()
  }
  const row = (title: string) => editor.getByRole('row').filter({ has: editor.getByRole('link', { name: title, exact: true }) })
  const viewButton = (title: string) => row(title).getByRole('button', { name: `Ver ${title} publicada`, exact: true })
  const dialog = () => editor.getByRole('dialog')

  test.beforeAll(async ({ browser }) => {
    // El administrador registra la web de EN y ES (el CMS la comprueba al guardar); PT queda sin URL.
    for (const [siteId, basePath] of [['illapa-en', '/'], ['illapa-es', '/es/']] as const) {
      const found = await (await page.request.get(`/api/sites?where[siteId][equals]=${siteId}&depth=0`)).json() as { docs: { id: number }[] }
      const saved = await page.request.patch(`/api/sites/${found.docs[0].id}`, { data: { frontendUrl: webBase + '/' }, headers: { Origin: origin } })
      expect(saved.status(), await saved.text()).toBe(200)
      expect((await saved.json()).doc).toMatchObject({ frontendUrl: webBase, frontendBasePath: basePath })
    }
    const pt = await (await page.request.get('/api/sites?where[siteId][equals]=illapa-pt&depth=0')).json() as { docs: { frontendUrl?: string | null }[] }
    expect(pt.docs[0].frontendUrl ?? null, 'illapa-pt no tiene web registrada en este fixture').toBeNull()
    editorContext = await browser.newContext()
    expect((await editorContext.request.post('/api/users/login', { data: { email: `${prefix}-editor@example.test`, password } })).status()).toBe(200)
    editor = await editorContext.newPage()
  })
  test.afterEach(async ({}, info) => {
    if (info.status !== info.expectedStatus && editor) {
      const path = info.outputPath('hu01-failure.png')
      await editor.screenshot({ path, fullPage: true }).then(() => info.attach('failure', { path, contentType: 'image/png' })).catch(() => {})
    }
  })
  test.afterAll(async () => { await editorContext?.close() })

  test('«Ver» abre en un panel la página publicada de ES, con su enlace a una pestaña nueva, y devuelve el foco al cerrar', async ({}, info) => {
    const title = `${free.title} (borrador)`
    const url = `${webBase}/es/${root.slug}/${child.slug}/${free.slug}/`
    await listing('illapa-es', '&estado=published')
    // La fila muestra a la vez el estado de trabajo y el publicado.
    await expect(row(title)).toContainText('Borrador')
    await expect(row(title)).toContainText('Publicada')
    await expect(dialog()).toHaveCount(0)
    await viewButton(title).click()
    const panel = editor.getByRole('dialog', { name: `Página publicada: ${title}`, exact: true })
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Cerrar', exact: true }), 'el foco entra en el cierre').toBeFocused()
    const frame = panel.locator('iframe')
    await expect(frame).toHaveAttribute('src', url)
    await expect(frame).toHaveAttribute('title', `Página publicada: ${title}`)
    await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    // Sin allow-top-navigation: la página publicada no puede navegar la ventana del CMS.
    await expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups')
    await expect(frame).not.toHaveAttribute('sandbox', /allow-top-navigation/)
    await expect(frame).toHaveAttribute('loading', 'lazy')
    const link = panel.getByRole('link', { name: 'Abrir en pestaña nueva', exact: true })
    await expect(link).toHaveAttribute('href', url)
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    // La web responde en esa dirección y el marco muestra la versión publicada, no el borrador posterior.
    expect((await editor.request.get(url)).status()).toBe(200)
    await expect(panel.frameLocator('iframe').getByRole('heading', { level: 1 })).toHaveText(free.title)
    const shot = info.outputPath('hu01-ver-panel.png')
    await editor.screenshot({ path: shot })
    await info.attach('hu01-ver-panel', { path: shot, contentType: 'image/png' })
    // Esc cierra y el foco vuelve a «Ver»; «Cerrar» hace lo mismo.
    await editor.keyboard.press('Escape')
    await expect(dialog()).toHaveCount(0)
    await expect(viewButton(title)).toBeFocused()
    await editor.keyboard.press('Enter')
    await expect(panel).toBeVisible()
    await panel.getByRole('button', { name: 'Cerrar', exact: true }).click()
    await expect(dialog()).toHaveCount(0)
    await expect(viewButton(title)).toBeFocused()

    // Una página sin versión publicada: «Ver» deshabilitado, alcanzable con el teclado y con su motivo.
    await listing('illapa-es', `&q=${linked.slug}`)
    const disabled = viewButton(linked.title)
    await expect(disabled).toBeDisabled()
    await expect(disabled).toHaveAttribute('aria-disabled', 'true')
    await expect(disabled).toHaveAccessibleDescription('Sin versión publicada')
    await expect(row(linked.title)).toContainText('Sin versión publicada')
    await expect(editor.getByTestId('published-unavailable')).toHaveCount(0)
  })

  test('EN se sirve en la raíz: «Ver» abre la página publicada sin prefijo', async () => {
    // El administrador publica una página en EN por la vía autorizada.
    const en = await context.browser()!.newContext()
    try {
      expect((await en.request.post('/api/users/login', { data: { email: `${prefix}-admin@example.test`, password } })).status()).toBe(200)
      expect((await en.request.post('/api/editorial/active-site', { data: { siteId: 'illapa-en' }, headers: { Origin: origin } })).status()).toBe(200)
      const created = await en.request.post('/api/pages/editorial', { headers: { Origin: origin }, data: { action: 'create', siteId: 'illapa-en',
        content: { title: english.title, slug: english.slug, summary: 'Synthetic summary', body: rich('Synthetic body'), seo: { title: english.title, description: 'Synthetic description', indexIntent: 'noindex' } } } })
      expect(created.status(), await created.text()).toBe(200)
      const draft = await created.json() as { id: string; version: string }
      const published = await en.request.post('/api/pages/editorial', { headers: { Origin: origin }, data: { action: 'publish-direct', id: draft.id, expectedVersion: draft.version } })
      expect(published.status(), await published.text()).toBe(200)
    } finally { await en.close() }
    const url = `${webBase}/${english.slug}/`
    await listing('illapa-en', `&q=${english.slug}`)
    await viewButton(english.title).click()
    const panel = editor.getByRole('dialog', { name: `Página publicada: ${english.title}`, exact: true })
    await expect(panel.locator('iframe')).toHaveAttribute('src', url)
    await expect(panel.locator('iframe')).toHaveAttribute('title', `Página publicada: ${english.title}`)
    await expect(panel.getByRole('link', { name: 'Abrir en pestaña nueva', exact: true })).toHaveAttribute('href', url)
    expect((await editor.request.get(url)).status()).toBe(200)
    await expect(panel.frameLocator('iframe').getByRole('heading', { level: 1 })).toHaveText(english.title)
    await editor.keyboard.press('Escape')
    await expect(dialog()).toHaveCount(0)
  })

  test('en un sitio sin URL del frontend, «Ver» está deshabilitado y explica por qué', async ({}, info) => {
    // Una página publicada de PT: lo único que falta para verla es la web del sitio.
    const pt = await context.browser()!.newContext()
    let ptId = ''
    try {
      expect((await pt.request.post('/api/users/login', { data: { email: `${prefix}-admin@example.test`, password } })).status()).toBe(200)
      expect((await pt.request.post('/api/editorial/active-site', { data: { siteId: 'illapa-pt' }, headers: { Origin: origin } })).status()).toBe(200)
      const created = await pt.request.post('/api/pages/editorial', { headers: { Origin: origin }, data: { action: 'create', siteId: 'illapa-pt',
        content: { title: portuguese.title, slug: portuguese.slug, summary: 'Resumo sintético', body: rich('Corpo sintético'), seo: { title: portuguese.title, description: 'Descrição sintética', indexIntent: 'noindex' } } } })
      expect(created.status(), await created.text()).toBe(200)
      const draft = await created.json() as { id: string; version: string }
      ptId = draft.id
      const published = await pt.request.post('/api/pages/editorial', { headers: { Origin: origin }, data: { action: 'publish-direct', id: draft.id, expectedVersion: draft.version } })
      expect(published.status(), await published.text()).toBe(200)
    } finally { await pt.close() }
    await listing('illapa-pt', `&q=${portuguese.slug}`)
    await expect(row(portuguese.title)).toContainText('Publicada')
    const button = viewButton(portuguese.title)
    await expect(button).toBeVisible()
    await expect(button).toBeDisabled()
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await expect(button).toHaveAttribute('aria-describedby', 'published-unavailable')
    const reason = editor.getByTestId('published-unavailable')
    await expect(reason).toBeVisible()
    await expect(reason).toContainText('no tiene registrada la URL de su web')
    await expect(reason).toContainText('ficha del sitio')
    await expect(button).toHaveAccessibleDescription(/no tiene registrada la URL de su web/)
    // Sigue siendo alcanzable con el teclado, pero no abre nada.
    await button.focus()
    await expect(button).toBeFocused()
    await editor.keyboard.press('Enter')
    await button.dispatchEvent('click')
    await expect(dialog()).toHaveCount(0)
    await expect(editor.locator('iframe')).toHaveCount(0)
    const shot = info.outputPath('hu01-ver-deshabilitado.png')
    await editor.screenshot({ path: shot })
    await info.attach('hu01-ver-deshabilitado', { path: shot, contentType: 'image/png' })
    // En el editor no hay panel: en su lugar se explica el mismo motivo.
    await listing('illapa-pt', `&id=${ptId}`)
    await expect(editor.locator('[id="title"]')).toHaveValue(portuguese.title)
    await expect(editor.getByTestId('published-panel-unavailable')).toContainText('no tiene registrada la URL de su web')
    await expect(editor.getByTestId('published-panel')).toHaveCount(0)
    await expect(editor.locator('iframe')).toHaveCount(0)
  })

  test('el editor muestra la página publicada junto al formulario y permite plegarla', async ({}, info) => {
    const title = `${free.title} (borrador)`
    const url = `${webBase}/es/${root.slug}/${child.slug}/${free.slug}/`
    await editor.setViewportSize({ width: 1440, height: 900 })
    await listing('illapa-es', `&id=${freeId}`)
    await expect(editor.locator('[id="title"]')).toHaveValue(title)
    const panel = editor.getByTestId('published-panel')
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('heading', { name: 'Página publicada', exact: true })).toBeVisible()
    const frame = panel.locator('iframe')
    await expect(frame).toHaveAttribute('src', url)
    await expect(frame).toHaveAttribute('title', `Página publicada: ${title}`)
    await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    // Sin allow-top-navigation: la página publicada no puede navegar la ventana del CMS.
    await expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups')
    await expect(frame).not.toHaveAttribute('sandbox', /allow-top-navigation/)
    const link = panel.getByRole('link', { name: 'Abrir en pestaña nueva', exact: true })
    await expect(link).toHaveAttribute('href', url)
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(panel.frameLocator('iframe').getByRole('heading', { level: 1 }), 'se ve lo publicado, no el borrador').toHaveText(free.title)
    // En pantallas anchas va al lado del formulario, no debajo.
    const form = await editor.locator('#editorial-form').boundingBox(), side = await panel.boundingBox()
    expect(side!.x).toBeGreaterThanOrEqual(form!.x + form!.width)
    const shot = info.outputPath('hu01-editor-panel.png')
    await editor.screenshot({ path: shot })
    await info.attach('hu01-editor-panel', { path: shot, contentType: 'image/png' })
    // Plegable; el enlace sigue disponible plegado.
    const toggle = panel.getByRole('button', { name: 'Ocultar', exact: true })
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await toggle.click()
    await expect(frame).toBeHidden()
    await expect(panel.getByRole('button', { name: 'Mostrar', exact: true })).toHaveAttribute('aria-expanded', 'false')
    await expect(link).toBeVisible()
    await panel.getByRole('button', { name: 'Mostrar', exact: true }).click()
    await expect(frame).toBeVisible()
    // En pantallas estrechas queda debajo del formulario.
    await editor.setViewportSize({ width: 900, height: 900 })
    const narrowForm = await editor.locator('#editorial-form').boundingBox(), below = await panel.boundingBox()
    expect(below!.y).toBeGreaterThanOrEqual(narrowForm!.y + narrowForm!.height)
    await editor.setViewportSize({ width: 1440, height: 900 })
  })

  test('HU-04 · el editor ve su borrador guardado con el aspecto de la web, sin publicar y sin que nadie más pueda verlo', async ({}, info) => {
    const draftTitle = `${free.title} (borrador)`
    const publishedUrl = `${webBase}/es/${root.slug}/${child.slug}/${free.slug}/`
    const cmsOrigin = new URL(editor.url()).origin
    await editor.setViewportSize({ width: 1440, height: 900 })
    await listing('illapa-es', `&id=${freeId}`)
    await expect(editor.locator('[id="title"]')).toHaveValue(draftTitle)
    const panel = editor.getByTestId('published-panel')
    // Con versión publicada se sigue abriendo en «Publicada»; el conmutador ofrece el borrador.
    await expect(panel).toHaveAttribute('data-mode', 'published')
    const modes = panel.getByRole('group', { name: 'Versión que se muestra' })
    await expect(modes.getByRole('button', { name: 'Publicada', exact: true })).toHaveAttribute('aria-pressed', 'true')
    const version = (await editor.getByText(/^Versión: \d+$/).textContent())!.replace('Versión: ', '')
    const link = `/api/editorial/preview-link?siteId=illapa-es&id=${freeId}&v=${version}`
    await modes.getByRole('button', { name: 'Borrador', exact: true }).click()
    await expect(panel).toHaveAttribute('data-mode', 'draft')
    await expect(panel.getByRole('heading', { name: 'Vista previa del borrador', exact: true })).toBeVisible()
    await expect(modes.getByRole('button', { name: 'Borrador', exact: true })).toHaveAttribute('aria-pressed', 'true')
    const frame = panel.getByTestId('preview-frame')
    await expect(frame).toHaveAttribute('src', link)
    await expect(frame).toHaveAttribute('title', `Vista previa del borrador: ${draftTitle}`)
    await expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups')
    await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    // La web del sitio renderiza el borrador, no lo publicado, y lo dice.
    const inside = panel.frameLocator('[data-testid="preview-frame"]')
    await expect(inside.getByRole('heading', { level: 1 })).toHaveText(draftTitle)
    await expect(inside.locator('[data-preview-status="ready"]')).toContainText('Vista previa del borrador')
    await expect(inside.locator('[data-preview-status="ready"]')).toHaveAttribute('data-preview-version', version)
    await expect(panel.getByRole('link', { name: 'Abrir en pestaña nueva', exact: true })).toHaveAttribute('href', link)
    await expect(panel.getByTestId('preview-dirty')).toHaveCount(0)
    const shot = info.outputPath('hu04-vista-previa.png')
    await editor.screenshot({ path: shot })
    await info.attach('hu04-vista-previa', { path: shot, contentType: 'image/png' })

    // El enlace acuña un token y redirige a la web registrada, sin caché ni Referer.
    const minted = await editor.request.get(link, { maxRedirects: 0 })
    expect(minted.status()).toBe(303)
    expect(minted.headers()['cache-control']).toContain('no-store')
    expect(minted.headers()['referrer-policy']).toBe('no-referrer')
    const target = new URL(minted.headers().location)
    expect(target.origin + target.pathname).toBe(`${webBase}/preview/illapa-es/`)
    const token = target.searchParams.get('token') ?? ''
    expect(token).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/)
    // La respuesta de la web: sin índice, sin caché y enmarcable solo por el CMS.
    const anonymous = await editorContext.browser()!.newContext()
    try {
      const shown = await anonymous.request.get(target.toString())
      expect(shown.status()).toBe(200)
      expect(shown.headers()['x-robots-tag']).toBe('noindex, nofollow')
      expect(shown.headers()['cache-control']).toContain('no-store')
      expect(shown.headers()['referrer-policy']).toBe('no-referrer')
      expect(shown.headers()['content-security-policy']).toBe(`frame-ancestors ${cmsOrigin}`)
      expect(await shown.text()).toContain(draftTitle)
      // Lo público no cambió: la página publicada sigue sin el borrador.
      const live = await (await anonymous.request.get(publishedUrl)).text()
      expect(live).toContain(free.title)
      expect(live).not.toContain(draftTitle)
      // Sin token, con uno alterado o con el de otro sitio no hay contenido.
      const tampered = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')
      for (const url of [`${webBase}/preview/illapa-es/`, `${webBase}/preview/illapa-es/?token=${tampered}`, `${webBase}/preview/illapa-en/?token=${token}`]) {
        const denied = await anonymous.request.get(url)
        expect(denied.headers()['x-robots-tag']).toBe('noindex, nofollow')
        const body = await denied.text()
        expect(body, url).not.toContain(draftTitle)
        expect(body, url).toContain('data-preview-status="expired"')
      }
      // El CMS responde 404 uniforme: sin token, token alterado, token en otro sitio.
      const page404 = (headers: Record<string, string>, siteId = 'illapa-es') => anonymous.request.get(`${cmsOrigin}/api/editorial/preview-page?siteId=${siteId}`, { headers })
      const bodies = new Set<string>()
      for (const response of [await page404({}), await page404({ 'x-illapa-preview-token': tampered }), await page404({ 'x-illapa-preview-token': token }, 'illapa-en')]) {
        expect(response.status()).toBe(404)
        bodies.add(await response.text())
      }
      expect(bodies.size, 'el 404 no distingue el motivo').toBe(1)
      expect((await page404({ 'x-illapa-preview-token': token })).status()).toBe(200)
      // Sin sesión no se acuñan tokens; el token de página no sirve como token de imagen.
      expect((await anonymous.request.get(cmsOrigin + link, { maxRedirects: 0 })).status()).toBe(403)
      expect((await anonymous.request.get(`${cmsOrigin}/api/editorial/preview-image?token=${token}`)).status()).toBe(404)
    } finally { await anonymous.close() }

    // Lo que aún no se guardó no aparece en la vista previa: se avisa.
    await editor.locator('[id="title"]').fill(`${draftTitle} sin guardar`)
    await expect(panel.getByTestId('preview-dirty')).toContainText('cambios sin guardar')
    await expect(inside.getByRole('heading', { level: 1 })).toHaveText(draftTitle)
    await editor.locator('[id="title"]').fill(draftTitle)
    await expect(panel.getByTestId('preview-dirty')).toHaveCount(0)

    // Una página que nunca se publicó solo tiene borrador: el panel lo muestra sin conmutador.
    await listing('illapa-es', `&q=${linked.slug}`)
    await row(linked.title).getByRole('link', { name: linked.title, exact: true }).click()
    await editorReady()
    await expect(editor.locator('[id="title"]')).toHaveValue(linked.title)
    await expect(panel).toHaveAttribute('data-mode', 'draft')
    await expect(panel.getByRole('group', { name: 'Versión que se muestra' })).toHaveCount(0)
    await expect(panel.frameLocator('[data-testid="preview-frame"]').locator('[data-preview-status]')).toBeVisible()
  })
})
