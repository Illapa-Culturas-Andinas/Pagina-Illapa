import { test, expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { selectSite, waitForAdminShell } from './editorial-context'

/** HU-03 (RF-11, RF-08) · Reordenar los componentes de una página, en el
 * navegador real contra el CMS como illapa_app y el fixture desechable
 * unificado (UNIFIED_E2E=1): arrastre con el ratón y con el teclado, botones
 * Subir, Bajar y Mover al final con foco y anuncio, posiciones fijas de una
 * plantilla, y el orden guardado tal como lo sirven la API pública v2 y la web
 * (WEB_QA_URL) después de publicar. */
test.skip(process.env.UNIFIED_E2E !== '1', 'Requiere el fixture desechable unificado (UNIFIED_E2E=1)')
test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1280, height: 1500 } })

const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const origin = new URL(process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3001').origin
const webBase = (process.env.WEB_QA_URL ?? '').replace(/\/$/, '')
const ref = Date.now().toString(36)
const category = { title: `Orden ${ref}`, slug: `orden-${ref}` }
const free = { title: `Orden libre ${ref}`, slug: `orden-libre-${ref}` }
const linked = { title: `Orden con plantilla ${ref}`, slug: `orden-plantilla-${ref}` }
const name = (label: string) => `${label} ${ref}`
const rich = (text: string) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
const heading = (label: string, extra: object = {}) => ({ blockType: 'heading', level: '2', text: name(label), ...extra })
let categoryId = ''

let context: BrowserContext, page: Page
const saves: string[] = []
test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({ viewport: { width: 1280, height: 1500 } })
  expect((await context.request.post('/api/users/login', { data: { email: `${prefix}-admin@example.test`, password } })).status()).toBe(200)
  page = await context.newPage()
  // Ninguna orden de guardado sale del navegador si no la da el editor.
  page.on('request', request => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/pages/editorial') saves.push(String(request.postDataJSON()?.action)) })
  await page.goto('/admin')
  await selectSite(page, 'illapa-es')
  const created = await command('categories', { action: 'create', siteId: 'illapa-es', content: category })
  categoryId = created.id
  await command('categories', { action: 'publish-direct', id: created.id, expectedVersion: created.version })
})
test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) {
    const path = info.outputPath('reorder-failure.png')
    await page.screenshot({ path, fullPage: true }).then(() => info.attach('failure', { path, contentType: 'image/png' })).catch(() => {})
  }
})
test.afterAll(async () => { await context.close() })

async function command(collection: string, data: object) {
  const response = await page.request.post(`/api/${collection}/editorial`, { data, headers: { Origin: origin } })
  expect(response.status(), await response.text()).toBe(200)
  return response.json() as Promise<{ id: string; version: string }>
}
const section = (title: string) => page.getByRole('navigation', { name: 'Secciones editoriales' }).getByRole('button', { name: title, exact: true }).click()
async function ready() {
  await waitForAdminShell(page)
  await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-ready', 'true')
}
async function openComposition(id: string) {
  await page.goto(`/admin/editorial?modulo=paginas&id=${id}`)
  await ready()
  await section('Composición y componentes')
}
async function save() {
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
  await expect(page.getByText(/Operación completada: draft/)).toBeVisible({ timeout: 30000 })
  await ready()
}
async function publishDirect() {
  await section('Publicación')
  await page.getByRole('button', { name: 'Publicar directamente', exact: true }).click()
  await expect(page.getByText(/Operación completada: published/)).toBeVisible({ timeout: 30000 })
  await ready()
}
const dirty = () => page.locator('.status-pill--dirty')
/** Textos de los encabezados, en el orden en que el editor los muestra. */
const shown = async (scope: Locator) => (await scope.locator('input[id^="sections."][id$=".text"]').evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value)))
  .map(value => value.replace(` ${ref}`, ''))
const centre = async (locator: Locator) => {
  const box = await locator.boundingBox()
  if (!box) throw new Error('El elemento no está a la vista')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
/** Arrastre real con el ratón: el asa de `source` se lleva hasta que el centro
 * de su tarjeta pasa el de `target`. Se activa al mover más de 5 px. */
async function drag(handle: Locator, source: Locator, target: Locator, during?: () => Promise<void>) {
  await handle.scrollIntoViewIfNeeded()
  const grip = await centre(handle), from = await centre(source), to = await centre(target)
  const travel = to.y - from.y + Math.sign(to.y - from.y) * 6
  await page.mouse.move(grip.x, grip.y)
  await page.mouse.down()
  await page.mouse.move(grip.x, grip.y + Math.sign(travel) * 10, { steps: 4 })
  await page.mouse.move(grip.x, grip.y + travel, { steps: 15 })
  await during?.()
  await page.mouse.up()
}
/** Con el teclado, la tarjeta levantada se desplaza al pulsar una flecha: se espera a verla fuera de su sitio. */
const lifted = (card: Locator) => expect.poll(() => card.evaluate(node => (node as HTMLElement).style.transform)).toMatch(/translate3d\(-?[\d.]+px, -[1-9]/)
/** Desplazamiento vertical que el arrastre aplica a una tarjeta (0 si no se mueve). */
const translateY = (card: Locator) => card.evaluate(node => Number(/translate3d\([^,]+,\s*(-?[\d.]+)px/.exec((node as HTMLElement).style.transform)?.[1] ?? 0))
/** Flecha con un componente levantado. Entre el anuncio «levantado» y la primera medición de las tarjetas la
 * biblioteca de arrastre aún no sabe dónde está el componente e ignora la flecha (unos fotogramas; se ve en
 * máquinas lentas, no al ritmo de una persona). Si tras pulsarla ninguna tarjeta se desplaza, se pulsa de nuevo. */
async function arrow(key: 'ArrowUp' | 'ArrowDown') {
  const shifted = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="component-sortable"] [style*="translate3d"]')]
    .some(node => Number(/translate3d\([^,]+,\s*(-?[\d.]+)px/.exec(node.style.transform)?.[1] ?? 0) !== 0))
  await expect(async () => {
    await page.keyboard.press(key)
    await expect.poll(shifted, { timeout: 1500 }).toBe(true)
  }).toPass({ timeout: 15000 })
}
/** Orden de los encabezados de la página tal como lo publica el CMS y lo pinta la web. */
async function published(route: string) {
  const response = await page.request.get(`/public/v2/page?siteId=illapa-es&pathname=${encodeURIComponent(route)}`)
  expect(response.status()).toBe(200)
  const dto = await response.json() as { components: { type: string; text?: string }[] }
  return dto.components.filter(component => component.type === 'heading').map(component => String(component.text).replace(` ${ref}`, ''))
}
async function rendered(route: string) {
  const web = await context.newPage()
  try {
    await web.goto(`${webBase}/qa/es${route}`)
    await expect(web.getByRole('heading', { level: 1 })).toBeVisible()
    return (await web.getByRole('heading', { level: 2 }).allTextContents()).filter(text => text.endsWith(ref)).map(text => text.replace(` ${ref}`, ''))
  } finally { await web.close() }
}

test('página libre: se arrastra con ratón y teclado, los botones mueven con foco y anuncio, y nada se guarda hasta «Guardar borrador»', async () => {
  const created = await command('pages', { action: 'create', siteId: 'illapa-es', content: {
    title: free.title, slug: free.slug, summary: 'Resumen sintético', body: rich('Introducción sintética'), pageKind: 'generic', primaryCategory: Number(categoryId),
    seo: { title: free.title, description: 'Descripción sintética', indexIntent: 'noindex' },
    sections: ['Uno', 'Dos', 'Tres', 'Cuatro'].map(label => heading(label)),
  } })
  saves.length = 0
  await openComposition(created.id)
  const list = page.locator('fieldset.component-list')
  const cards = list.getByTestId('component-card')
  const card = (label: string) => cards.filter({ hasText: `Nombre: ${name(label)}` })
  const handle = (position: number) => list.getByRole('button', { name: `Arrastrar ${position} Encabezado`, exact: true })
  const button = (action: string, position: number) => list.getByRole('button', { name: `${action} ${position} Encabezado`, exact: true })
  const announcement = list.locator('> p.sr-only[aria-live="polite"]')
  await expect(cards).toHaveCount(4)
  await expect.poll(() => shown(list)).toEqual(['Uno', 'Dos', 'Tres', 'Cuatro'])
  await expect(list.getByTestId('reorder-hint')).toContainText('arrastre un componente por su asa')
  await expect(dirty()).toHaveCount(0)

  // El asa es un botón con nombre e instrucciones en español; la región en inglés de la biblioteca queda silenciada.
  await expect(handle(1)).toBeEnabled()
  await expect(handle(1)).toHaveAccessibleDescription(/Pulse Espacio para levantar el componente.*Subir, Bajar y Mover al final/)
  await expect(handle(1)).not.toHaveAttribute('aria-roledescription', /.*/)
  // El silenciado depende del marcado interno de @dnd-kit y Payload (región hija directa de la lista):
  // si una actualización la mueve o la renombra, esta cuenta falla en lugar de volver al inglés en silencio.
  await expect(list.locator('[data-testid="component-sortable"] > [id^="DndLiveRegion"]')).toHaveCount(1)
  await expect(list.locator('[id^="DndLiveRegion"]')).toHaveAttribute('aria-live', 'off')
  await expect(list.locator('[id^="DndLiveRegion"]')).not.toHaveAttribute('role', /.*/)
  await page.screenshot({ path: test.info().outputPath('hu03-libre-expandida.png'), fullPage: true })

  // Arrastre con el ratón: «Uno» baja hasta el lugar de «Tres». Con movimiento reducido las tarjetas no se animan.
  await list.getByRole('button', { name: 'Contraer todos', exact: true }).click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await drag(handle(1), card('Uno'), card('Tres'), async () => {
    await expect(card('Uno')).toHaveAttribute('data-dragging', 'true')
    await expect(handle(1)).toHaveAttribute('aria-pressed', 'true')
    await expect(announcement).toHaveText(`1 Encabezado levantado, posición 1 de 4. Suéltelo sobre otro componente para cambiar el orden.`)
    expect(await card('Dos').evaluate(node => getComputedStyle(node).transitionDuration)).toBe('0s')
    await page.screenshot({ path: test.info().outputPath('hu03-libre-arrastrando.png') })
  })
  await expect.poll(() => shown(list)).toEqual(['Dos', 'Tres', 'Uno', 'Cuatro'])
  await expect(announcement).toHaveText('1 Encabezado movido a la posición 3 de 4.')
  await expect(handle(3)).toBeFocused()
  await expect(card('Uno')).toContainText('Posición 3 de 4')
  await expect(dirty()).toHaveText('Cambios sin guardar')
  expect(saves, 'arrastrar no guarda por sí mismo').toEqual([])
  await page.emulateMedia({ reducedMotion: 'no-preference' })

  // Sin la preferencia de movimiento reducido, las tarjetas vecinas se desplazan con transición.
  await drag(handle(4), card('Cuatro'), card('Uno'), async () => {
    expect(await card('Uno').evaluate(node => getComputedStyle(node).transitionDuration)).not.toBe('0s')
  })
  await expect.poll(() => shown(list)).toEqual(['Dos', 'Tres', 'Cuatro', 'Uno'])
  await expect(announcement).toHaveText('4 Encabezado movido a la posición 3 de 4.')

  // Soltar en el mismo sitio no cambia nada y lo dice.
  const grip = await centre(handle(2))
  await page.mouse.move(grip.x, grip.y)
  await page.mouse.down()
  await page.mouse.move(grip.x, grip.y + 14, { steps: 5 })
  await expect(card('Tres')).toHaveAttribute('data-dragging', 'true')
  await page.mouse.move(grip.x, grip.y + 3, { steps: 5 })
  await page.mouse.up()
  await expect.poll(() => shown(list)).toEqual(['Dos', 'Tres', 'Cuatro', 'Uno'])
  await expect(announcement).toHaveText('Soltado sin cambios: 2 Encabezado sigue en la posición 2 de 4.')

  // «Mover al final» real: el primero pasa al último lugar; el botón queda deshabilitado y el foco pasa a «Subir».
  await expect(button('Mover al final', 4)).toBeDisabled()
  await button('Mover al final', 1).click()
  await expect.poll(() => shown(list)).toEqual(['Tres', 'Cuatro', 'Uno', 'Dos'])
  await expect(announcement).toHaveText('1 Encabezado movido a la posición 4 de 4.')
  await expect(button('Mover al final', 4)).toBeDisabled()
  await expect(button('Subir', 4)).toBeFocused()
  // Subir y Bajar con el teclado conservan el foco en el mismo control.
  await page.keyboard.press('Enter')
  await expect.poll(() => shown(list)).toEqual(['Tres', 'Cuatro', 'Dos', 'Uno'])
  await expect(button('Subir', 3)).toBeFocused()
  await expect(announcement).toHaveText('4 Encabezado movido a la posición 3 de 4.')
  await button('Bajar', 1).focus()
  await page.keyboard.press('Space')
  await expect.poll(() => shown(list)).toEqual(['Cuatro', 'Tres', 'Dos', 'Uno'])
  await expect(button('Bajar', 2)).toBeFocused()

  // El asa también se maneja con el teclado: Espacio levanta, las flechas mueven, Espacio suelta, Escape cancela.
  await handle(4).focus()
  await page.keyboard.press('Space')
  await expect(announcement).toContainText('4 Encabezado levantado, posición 4 de 4.')
  await arrow('ArrowUp')
  await lifted(card('Uno'))
  await page.keyboard.press('Space')
  await expect(announcement).toHaveText('4 Encabezado movido a la posición 3 de 4.')
  await expect.poll(() => shown(list)).toEqual(['Cuatro', 'Tres', 'Uno', 'Dos'])
  await expect(handle(3)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(announcement).toContainText('3 Encabezado levantado, posición 3 de 4.')
  await expect(handle(3)).toHaveAttribute('aria-pressed', 'true')
  await arrow('ArrowUp')
  await lifted(card('Uno'))
  await page.keyboard.press('Escape')
  await expect(announcement).toHaveText('Movimiento cancelado: 3 Encabezado sigue en la posición 3 de 4.')
  await expect.poll(() => shown(list)).toEqual(['Cuatro', 'Tres', 'Uno', 'Dos'])
  // Hacia abajo también, aunque la página tenga que desplazarse para seguirlo, y de vuelta arriba.
  await expect(handle(3)).not.toHaveAttribute('aria-pressed', 'true')
  await handle(3).focus()
  await page.keyboard.press('Space')
  await expect(announcement).toContainText('3 Encabezado levantado, posición 3 de 4.')
  await arrow('ArrowDown')
  await expect.poll(() => translateY(card('Dos')), 'el componente de abajo cede su sitio').toBeLessThan(0)
  await page.keyboard.press('Space')
  await expect.poll(() => shown(list)).toEqual(['Cuatro', 'Tres', 'Dos', 'Uno'])
  await expect(announcement).toHaveText('3 Encabezado movido a la posición 4 de 4.')
  await expect(handle(4)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(announcement).toContainText('4 Encabezado levantado, posición 4 de 4.')
  await arrow('ArrowUp')
  await expect.poll(() => translateY(card('Dos'))).toBeGreaterThan(0)
  await page.keyboard.press('Space')
  await expect.poll(() => shown(list)).toEqual(['Cuatro', 'Tres', 'Uno', 'Dos'])
  await expect(handle(3)).toBeFocused()
  expect(saves, 'ni los botones ni el teclado guardan').toEqual([])

  // Guardar, recargar: el orden persiste. Publicar: es el que sirven la API pública y la web.
  await page.screenshot({ path: test.info().outputPath('hu03-libre.png'), fullPage: true })
  await save()
  expect(saves).toEqual(['edit'])
  await expect(dirty()).toHaveCount(0)
  await page.reload()
  await ready()
  await section('Composición y componentes')
  await expect.poll(() => shown(page.locator('fieldset.component-list'))).toEqual(['Cuatro', 'Tres', 'Uno', 'Dos'])
  await publishDirect()
  const route = `/${category.slug}/${free.slug}/`
  expect(await published(route)).toEqual(['Cuatro', 'Tres', 'Uno', 'Dos'])
  if (webBase) expect(await rendered(route), 'la web muestra el orden guardado').toEqual(['Cuatro', 'Tres', 'Uno', 'Dos'])
})

test('página con plantilla: los componentes locales se reordenan dentro de su ubicación; las posiciones de la plantilla son fijas y lo explican', async () => {
  const made = await page.request.post('/api/templates/command', { headers: { Origin: origin },
    data: { action: 'create', content: { title: `Plantilla de orden ${ref}`, mode: 'flexible', slots: [{ type: 'heading', label: 'Título fijo' }, { type: 'heading', label: 'Cierre fijo' }] } } })
  expect(made.status(), await made.text()).toBe(200)
  const template = await made.json() as { id: string; revision: number }
  const impact = (await (await page.request.get(`/api/templates/workspace?id=${template.id}`)).json()).selected.impact.hash
  expect((await page.request.post('/api/templates/command', { headers: { Origin: origin },
    data: { action: 'publish', id: template.id, expectedRevision: template.revision, direct: true, impactHash: impact } })).status()).toBe(200)
  const catalog = await (await page.request.get(`/api/templates/catalog?id=${template.id}`)).json() as { template: { slots: { slotId: string; label: string }[] } }
  const [first, last] = catalog.template.slots.map(slot => slot.slotId)
  const after = { placement: 'after', anchor: first }
  const created = await command('pages', { action: 'create', siteId: 'illapa-es', content: {
    title: linked.title, slug: linked.slug, summary: 'Resumen sintético', body: rich('Introducción sintética'), pageKind: 'generic', primaryCategory: Number(categoryId),
    seo: { title: linked.title, description: 'Descripción sintética', indexIntent: 'noindex' }, template: Number(template.id),
    sections: [heading('Título', { slot: first }), heading('Alfa', after), heading('Zeta', { placement: 'end' }), heading('Beta', after), heading('Cierre', { slot: last }), heading('Gama', after)],
  } })
  saves.length = 0
  await openComposition(created.id)
  const composition = page.getByTestId('page-composition')
  const structure = composition.locator('.composition-structure')
  const order = composition.getByTestId('effective-order').locator('li')
  await expect(order).toHaveText(['Título fijo (plantilla)', 'Encabezado (local)', 'Encabezado (local)', 'Encabezado (local)', 'Cierre fijo (plantilla)', 'Encabezado (local)'])
  await expect.poll(() => shown(structure)).toEqual(['Título', 'Alfa', 'Beta', 'Gama', 'Cierre', 'Zeta'])
  const announcement = composition.locator('> p.sr-only[aria-live="polite"]')
  const local = (label: string) => structure.locator('.composition-local').filter({ hasText: `Nombre: ${name(label)}` })
  const fixed = (label: string) => structure.locator('.composition-slot').filter({ hasText: `Nombre: ${label}` })
  const handleOf = (label: string) => local(label).getByRole('button', { name: /^Arrastrar Componente local \d+: Encabezado$/ })
  const act = (label: string, action: string) => local(label).getByRole('button', { name: new RegExp(`^${action} Componente local \\d+: Encabezado$`) })
  await expect(composition.getByTestId('reorder-hint')).toContainText('Los componentes de la plantilla tienen la posición fija.')

  // Posición fija: sin asa ni botones de movimiento, y con el motivo a la vista.
  for (const label of ['Título fijo', 'Cierre fijo']) {
    await expect(fixed(label).getByTestId('fixed-position')).toHaveText('Posición fija')
    await expect(fixed(label).getByRole('list', { name: /^Restricciones de/ })).toContainText('Posición fija: el orden lo decide la plantilla; este componente no se puede mover ni recibe componentes arrastrados.')
    await expect(fixed(label).getByRole('button', { name: /^(Arrastrar|Subir|Bajar|Mover)/ })).toHaveCount(0)
  }
  // Cada ubicación es su propia lista: tres locales tras «Título fijo» y uno al final, solo, sin nada que reordenar.
  await expect(structure.getByTestId('component-sortable')).toHaveCount(2)
  await expect(structure.getByTestId('component-sortable').first().locator('.composition-local')).toHaveCount(3)
  await expect(structure.locator('.composition-slot').locator('xpath=ancestor::*[@data-testid="component-sortable"]')).toHaveCount(0)
  await expect(handleOf('Zeta')).toBeDisabled()
  await expect(act('Zeta', 'Mover al final de su ubicación')).toBeDisabled()
  await expect(local('Alfa').getByRole('list', { name: /^Restricciones de/ })).toContainText('Se reordena solo entre los componentes locales de su misma ubicación')
  await expect(handleOf('Alfa')).toHaveAccessibleDescription(/Pulse Espacio para levantar el componente/)
  // También aquí la región en inglés de la biblioteca, una por ubicación, queda silenciada.
  const regions = structure.locator('[data-testid="component-sortable"] > [id^="DndLiveRegion"]')
  await expect(regions).toHaveCount(2)
  for (const region of await regions.all()) {
    await expect(region).toHaveAttribute('aria-live', 'off')
    await expect(region).not.toHaveAttribute('role', /.*/)
  }
  await expect(dirty()).toHaveCount(0)

  // Contraer cada tarjeta para arrastrar distancias cortas.
  const expanded = structure.getByRole('button', { name: /^Contraer / })
  while (await expanded.count() > 0) await expanded.first().click()
  await page.screenshot({ path: test.info().outputPath('hu03-plantilla.png'), fullPage: true })

  // Arrastre dentro de la ubicación: «Alfa» baja al lugar de «Gama».
  await drag(handleOf('Alfa'), local('Alfa'), local('Gama'), async () => {
    await expect(announcement).toHaveText(/^Componente local 2: Encabezado levantado, posición 1 de 3 en su ubicación\./)
    await page.screenshot({ path: test.info().outputPath('hu03-plantilla-arrastrando.png') })
  })
  await expect.poll(() => shown(structure)).toEqual(['Título', 'Beta', 'Gama', 'Alfa', 'Cierre', 'Zeta'])
  await expect(announcement).toHaveText('Componente local movido a la posición 3 de 3 en su ubicación.')
  await expect(handleOf('Alfa')).toBeFocused()
  await expect(dirty()).toHaveText('Cambios sin guardar')
  expect(saves, 'arrastrar no guarda por sí mismo').toEqual([])

  // Un componente de plantilla no es destino: soltar «Alfa» sobre «Título fijo» lo deja el primero de su
  // ubicación, siempre después del componente fijo. Soltarlo más allá de «Cierre fijo», el último de la suya.
  await drag(handleOf('Alfa'), local('Alfa'), fixed('Título fijo'))
  await expect.poll(() => shown(structure)).toEqual(['Título', 'Alfa', 'Beta', 'Gama', 'Cierre', 'Zeta'])
  await drag(handleOf('Alfa'), local('Alfa'), local('Zeta'))
  await expect.poll(() => shown(structure)).toEqual(['Título', 'Beta', 'Gama', 'Alfa', 'Cierre', 'Zeta'])
  await expect(structure.getByTestId('component-sortable').first().locator('.composition-local')).toHaveCount(3)
  await expect(order.first()).toHaveText('Título fijo (plantilla)')
  await expect(order.nth(4)).toHaveText('Cierre fijo (plantilla)')

  // Con el teclado dentro de la ubicación: Espacio levanta, una flecha mueve, Espacio suelta; el foco vuelve al asa, no a la tarjeta.
  await handleOf('Alfa').focus()
  await page.keyboard.press('Space')
  await expect(announcement).toHaveText(/^Componente local \d+: Encabezado levantado, posición 3 de 3 en su ubicación\./)
  await arrow('ArrowUp')
  await lifted(local('Alfa'))
  // La flecha puede desplazar la página; se suelta cuando «Gama» ya cede su sitio (destino actualizado), no antes.
  await expect.poll(() => translateY(local('Gama'))).toBeGreaterThan(0)
  await page.keyboard.press('Space')
  await expect.poll(() => shown(structure)).toEqual(['Título', 'Beta', 'Alfa', 'Gama', 'Cierre', 'Zeta'])
  await expect(announcement).toHaveText('Componente local movido a la posición 2 de 3 en su ubicación.')
  await expect(handleOf('Alfa')).toBeFocused()
  // El foco sigue en el asa pasado el fotograma en que la biblioteca lo devuelve a la tarjeta.
  await page.waitForTimeout(300)
  await expect(handleOf('Alfa')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(announcement).toHaveText(/^Componente local \d+: Encabezado levantado, posición 2 de 3 en su ubicación\./)
  await arrow('ArrowDown')
  await expect.poll(() => translateY(local('Alfa'))).toBeGreaterThan(0)
  await expect.poll(() => translateY(local('Gama'))).toBeLessThan(0)
  await page.keyboard.press('Space')
  await expect.poll(() => shown(structure)).toEqual(['Título', 'Beta', 'Gama', 'Alfa', 'Cierre', 'Zeta'])
  await expect(announcement).toHaveText('Componente local movido a la posición 3 de 3 en su ubicación.')
  await page.waitForTimeout(300)
  await expect(handleOf('Alfa')).toBeFocused()

  // Botones: Mover al final de su ubicación, Subir y Bajar, con foco y anuncio.
  await act('Beta', 'Mover al final de su ubicación').click()
  await expect.poll(() => shown(structure)).toEqual(['Título', 'Gama', 'Alfa', 'Beta', 'Cierre', 'Zeta'])
  await expect(announcement).toHaveText('Componente local movido a la posición 3 de 3 en su ubicación.')
  await expect(act('Beta', 'Mover al final de su ubicación')).toBeDisabled()
  await expect(act('Beta', 'Subir')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => shown(structure)).toEqual(['Título', 'Gama', 'Beta', 'Alfa', 'Cierre', 'Zeta'])
  await expect(act('Beta', 'Subir')).toBeFocused()
  await expect(announcement).toHaveText('Componente local movido a la posición 2 de 3 en su ubicación.')
  await act('Gama', 'Bajar').click()
  await expect.poll(() => shown(structure)).toEqual(['Título', 'Beta', 'Gama', 'Alfa', 'Cierre', 'Zeta'])
  await expect(act('Gama', 'Bajar')).toBeFocused()
  await expect(act('Beta', 'Subir')).toBeDisabled()
  expect(saves).toEqual([])

  // Guardar, recargar y publicar: el mismo orden en el editor, en la API pública y en la web.
  await save()
  expect(saves).toEqual(['edit'])
  await page.reload()
  await ready()
  await section('Composición y componentes')
  await expect.poll(() => shown(page.locator('.composition-structure'))).toEqual(['Título', 'Beta', 'Gama', 'Alfa', 'Cierre', 'Zeta'])
  await publishDirect()
  const route = `/${category.slug}/${linked.slug}/`
  expect(await published(route)).toEqual(['Título', 'Beta', 'Gama', 'Alfa', 'Cierre', 'Zeta'])
  if (webBase) expect(await rendered(route), 'la web muestra el orden guardado').toEqual(['Título', 'Beta', 'Gama', 'Alfa', 'Cierre', 'Zeta'])
})

test('solo lectura: sin permiso de edición el asa y los botones de movimiento quedan deshabilitados', async ({ browser }) => {
  const reader = await browser.newContext()
  try {
    expect((await reader.request.post('/api/users/login', { data: { email: `${prefix}-reviewer@example.test`, password } })).status()).toBe(200)
    const view = await reader.newPage()
    await view.goto('/admin')
    await selectSite(view, 'illapa-es')
    await view.goto(`/admin/editorial?modulo=paginas&q=${free.slug}`)
    await waitForAdminShell(view)
    await view.getByRole('link', { name: free.title, exact: true }).click()
    await expect(view.getByTestId('editorial-workspace')).toHaveAttribute('data-ready', 'true')
    await view.getByRole('navigation', { name: 'Secciones editoriales' }).getByRole('button', { name: 'Composición y componentes', exact: true }).click()
    const list = view.locator('fieldset.component-list')
    await expect(list.getByTestId('component-card')).toHaveCount(4)
    // Cuatro controles de movimiento por tarjeta: sin esta cuenta, un bucle vacío pasaría sin comprobar nada.
    const controls = list.getByRole('button', { name: /^(Arrastrar|Subir|Bajar|Mover al final) \d Encabezado$/ })
    await expect(controls).toHaveCount(16)
    for (const control of await controls.all()) await expect(control).toBeDisabled()
  } finally { await reader.close() }
})
