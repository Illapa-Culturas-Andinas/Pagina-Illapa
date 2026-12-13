import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { waitForAdminShell } from './editorial-context'

/** M2 de la auditoría externa del PR #29: atrás y adelante con cambios sin
 * guardar conservan el historial en navegadores con y sin recorridos cancelables.
 * «native» usa la Navigation API cancelable de Chromium. «fallback» la retira
 * antes de cargar la página y ejercita el camino de `popstate` que usan los
 * navegadores sin ella; Firefox y WebKit no forman parte del soporte declarado
 * (ver docs/content-model/ADMIN_NAVIGATION.md). */
test.skip(process.env.UNIFIED_E2E !== '1', 'Requires the disposable unified fixture')
const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const stamp = Date.now().toString(36)

async function open(context: BrowserContext, mode: 'native' | 'fallback') {
  if (mode === 'fallback') await context.addInitScript(() => { Object.defineProperty(window, 'navigation', { value: undefined, configurable: true }) })
  const response = await context.request.post('/api/users/login', { data: { email: `${prefix}-admin@example.test`, password } })
  expect(response.status()).toBe(200)
  const page = await context.newPage()
  await page.goto('/admin/plantillas')
  await waitForAdminShell(page) // la selección automática del primer sitio recarga una vez
  await expect(page.getByRole('heading', { name: 'Todas las plantillas' })).toBeVisible()
  expect(await page.evaluate(() => Boolean((window as unknown as { navigation?: unknown }).navigation))).toBe(mode === 'native')
  return page
}
/** La traversal cancelada (Navigation API) puede dejar a Playwright esperando una carga que no ocurre. */
const back = (page: Page) => page.goBack({ timeout: 2000 }).catch(error => expect(error.message).toMatch(/Timeout|ERR_ABORTED|interrupted/))
const forward = (page: Page) => page.goForward({ timeout: 2000 }).catch(error => expect(error.message).toMatch(/Timeout|ERR_ABORTED|interrupted/))
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Cambios sin guardar' })
const length = (page: Page) => page.evaluate(() => window.history.length)
const sameEntry = (page: Page, expected: RegExp) => expect(page).toHaveURL(expected)

for (const mode of ['native', 'fallback'] as const) {
  test.describe(`historial · ${mode}`, () => {
    test('continuar editando conserva la entrada posterior y el adelante posterior la sigue ofreciendo', async ({ context }) => {
      const page = await open(context, mode)
      await page.getByRole('button', { name: 'Nueva plantilla', exact: true }).click()
      await expect(page.locator('#template-title')).toBeVisible()
      await page.getByRole('button', { name: 'Crear desde página', exact: true }).click()
      await expect(page.locator('#derive-site')).toBeVisible()
      await back(page) // sin cambios: sale sin decisión
      await sameEntry(page, /vista=nuevo/)
      const title = page.locator('#template-title')
      await expect(title).toBeVisible()
      await title.fill(`Historial ${stamp}`)
      const entries = await length(page)

      // Atrás con cambios: decisión; continuar editando deja todo igual.
      await back(page)
      await expect(dialog(page)).toBeVisible()
      await dialog(page).getByRole('button', { name: 'Continuar editando', exact: true }).click()
      await sameEntry(page, /vista=nuevo/)
      await expect(title).toHaveValue(`Historial ${stamp}`)
      expect(await length(page), 'no se añadieron ni descartaron entradas').toBe(entries)

      // La entrada posterior (Crear desde página) sigue existiendo: adelante la ofrece y descartar la abre.
      await forward(page)
      await expect(dialog(page)).toBeVisible()
      await dialog(page).getByRole('button', { name: 'Descartar y continuar', exact: true }).click()
      await sameEntry(page, /vista=desde-pagina/)
      await expect(page.locator('#derive-site')).toBeVisible()
      expect(await length(page)).toBe(entries)

      // Y la entrada anterior sigue siendo el listado.
      await back(page); await back(page)
      await sameEntry(page, /\/admin\/plantillas$/)
      await expect(page.getByRole('heading', { name: 'Todas las plantillas' })).toBeVisible()
      await expect(page.locator('#template-title')).toHaveCount(0)
    })

    test('atrás con cambios: descartar abre la entrada anterior; el formulario no sobrevive', async ({ context }) => {
      const page = await open(context, mode)
      await page.getByRole('button', { name: 'Nueva plantilla', exact: true }).click()
      await page.locator('#template-title').fill(`Descartar ${stamp}`)
      const entries = await length(page)
      await back(page)
      await expect(dialog(page)).toBeVisible()
      await dialog(page).getByRole('button', { name: 'Descartar y continuar', exact: true }).click()
      await sameEntry(page, /\/admin\/plantillas$/)
      await expect(page.getByRole('heading', { name: 'Todas las plantillas' })).toBeVisible()
      await expect(page.locator('#template-title')).toHaveCount(0)
      expect(await length(page)).toBe(entries)
      // Adelante vuelve a la entrada del formulario, ya sin los cambios descartados.
      await forward(page)
      await sameEntry(page, /vista=nuevo/)
      await expect(page.locator('#template-title')).toHaveValue('')
    })

    test('guardar y continuar: el borrador se guarda en la entrada del formulario y luego se sale', async ({ context }) => {
      const title = `Guardar y salir ${mode} ${stamp}`
      const page = await open(context, mode)
      await page.goto('/admin/editorial?modulo=paginas')
      await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-ready', 'true')
      const site = await page.locator('[data-testid="site-selector"]:visible').first().inputValue()
      if (!site) throw new Error('el fixture debe tener un sitio activo')
      await page.getByTestId('editorial-workspace').getByRole('link', { name: 'Crear página', exact: true }).click()
      await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-view', 'record')
      await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-ready', 'true')
      await page.locator('[id="title"]').fill(title)
      await back(page)
      await expect(dialog(page)).toBeVisible()
      await dialog(page).getByRole('button', { name: 'Guardar y continuar', exact: true }).click()
      await sameEntry(page, /\/admin\/editorial\?modulo=paginas(&|$)(?!.*vista=nuevo)/)
      await expect(page.getByTestId('editorial-workspace')).toHaveAttribute('data-view', 'list')
      const created = await context.request.get(`/api/editorial/workspace?${new URLSearchParams({ siteId: site, collection: 'pages', mode: 'list', pagina: '1', q: title })}`)
      const rows = ((await created.json()).list.rows as { id: string; title: string }[]).filter(row => row.title === title)
      expect(rows, 'un único borrador guardado').toHaveLength(1)
      // El guardado actualizó la dirección de la entrada del formulario, no la del destino.
      await forward(page)
      await sameEntry(page, new RegExp(`[?&]id=${rows[0].id}(&|$)`))
      await expect(page.locator('[id="title"]')).toHaveValue(title)
    })
  })
}

test.describe('historial · direcciones repetidas (respaldo sin Navigation API)', () => {
  test('adelante hacia una dirección repetida se restaura en la entrada correcta', async ({ context }) => {
    const page = await open(context, 'fallback')
    await page.getByRole('button', { name: 'Crear desde página', exact: true }).click()
    await expect(page.locator('#derive-site')).toBeVisible() // entrada 1: derivación
    await page.getByRole('button', { name: 'Nueva plantilla', exact: true }).click()
    await expect(page.locator('#template-title')).toBeVisible() // entrada 2: nueva
    await page.getByRole('button', { name: 'Crear desde página', exact: true }).click()
    await expect(page.locator('#derive-site')).toBeVisible() // entrada 3: derivación otra vez (misma dirección que la 1)
    await back(page)
    await sameEntry(page, /vista=nuevo/)
    await page.locator('#template-title').fill(`Repetida ${stamp}`)
    const entries = await length(page)
    await forward(page) // bloqueado: la entrada de destino repite la dirección de otra entrada
    await expect(dialog(page)).toBeVisible()
    await dialog(page).getByRole('button', { name: 'Continuar editando', exact: true }).click()
    await sameEntry(page, /vista=nuevo/)
    await expect(page.locator('#template-title')).toHaveValue(`Repetida ${stamp}`)
    expect(await length(page)).toBe(entries)
    await forward(page)
    await expect(dialog(page)).toBeVisible()
    await dialog(page).getByRole('button', { name: 'Descartar y continuar', exact: true }).click()
    await sameEntry(page, /vista=desde-pagina/)
    await expect(page.locator('#derive-site')).toBeVisible()
  })
})
