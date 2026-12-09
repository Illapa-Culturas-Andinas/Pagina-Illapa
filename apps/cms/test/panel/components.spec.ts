import { expect, test, type Browser } from '@playwright/test'
import { waitForAdminShell } from './editorial-context'

test.skip(process.env.UNIFIED_E2E !== '1', 'Requiere el fixture desechable unificado (UNIFIED_E2E=1)')

test('un redactor de sitio consulta el catálogo y las versiones, con el uso global protegido', async ({ page }) => {
  const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(`${prefix}-editor@example.test`)
  await page.locator('input[name="password"]').fill(process.env.ILLAPA_E2E_PASSWORD ?? '')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.waitForURL('**/admin')
  await waitForAdminShell(page) // the first load auto-selects a site and reloads once; navigating meanwhile aborts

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

const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const origin = new URL(process.env.CMS_TEST_REST_URL ?? 'http://127.0.0.1:3001').origin
const stamp = Date.now().toString(36)
const lexical = (text: string) => ({ root: { type: 'root', direction: 'ltr', format: '', indent: 0, version: 1, children: [
  { type: 'paragraph', direction: 'ltr', format: '', indent: 0, version: 1, children: [{ type: 'text', text, version: 1, detail: 0, format: 0, mode: 'normal', style: '' }] }] } })

async function signIn(browser: Browser, role: string) {
  const context = await browser.newContext()
  expect((await context.request.post('/api/users/login', { data: { email: `${prefix}-${role}@example.test`, password } })).status()).toBe(200)
  return context
}

for (const role of ['reviewer', 'publisher']) {
  test(`la vista de uso y dependencias no está disponible para ${role} (sin autoridad global sobre plantillas)`, async ({ browser }) => {
    const context = await signIn(browser, role)
    try {
      const page = await context.newPage()
      await page.goto('/admin/componentes?vista=uso&tipo=heading')
      await waitForAdminShell(page) // the first load auto-selects a site; settle it before the API activates another
      await expect(page.getByRole('alert').filter({ hasText: 'No tiene acceso a esta vista de componentes.' })).toBeVisible()
      await expect(page.getByRole('table')).toHaveCount(0)
      expect((await context.request.get('/api/templates/workspace')).status()).toBe(403)
    } finally { await context.close() }
  })
}

test('administración global: uso y dependencias con recuentos de páginas y plantillas reales', async ({ browser }) => {
  test.setTimeout(240000)
  const context = await signIn(browser, 'admin')
  try {
    const page = await context.newPage()
    const post = async (url: string, data: object) => {
      const response = await context.request.post(url, { data, headers: { Origin: origin } })
      expect(response.status(), `${url} ${JSON.stringify(data).slice(0, 80)} → ${(await response.text()).slice(0, 200)}`).toBe(200)
      return response.json() as Promise<Record<string, string | number>>
    }
    const activate = async (siteId: string) => {
      const { actor } = await (await context.request.get('/api/editorial/active-site')).json() as { actor: string }
      await post('/api/editorial/active-site', { siteId, expectedActor: actor })
    }
    type Counts = { sites: Record<string, string[]>; templates: Record<string, string[]> }
    const usage = async (): Promise<Counts> => {
      await page.goto('/admin/componentes?vista=uso&tipo=heading')
      await waitForAdminShell(page) // the first load auto-selects a site; settle it before the API activates another
      await expect(page.getByRole('heading', { level: 2, name: 'Páginas con Encabezado' })).toBeVisible()
      await expect(page.getByText('Cada columna cuenta páginas con al menos una instancia guardada, incluso si está oculta.')).toBeVisible()
      return page.evaluate(() => {
        const rows = (title: string) => {
          const heading = [...document.querySelectorAll('h2')].find(item => item.textContent?.startsWith(title))
          let table = heading?.nextElementSibling
          while (table?.tagName === 'P') table = table.nextElementSibling
          return table?.tagName === 'TABLE' ? [...table.querySelectorAll('tbody tr')].map(row => [row.querySelector('th')!.textContent!.trim(), ...[...row.querySelectorAll('td')].map(cell => cell.textContent!.trim())]) : []
        }
        return {
          sites: Object.fromEntries(rows('Páginas con').map(([name, ...cells]) => [name.match(/\(([^)]+)\)$/)![1], cells])),
          templates: Object.fromEntries(rows('Plantillas con').map(([name, ...cells]) => [name, cells])),
        }
      })
    }
    const full = (title: string, slug: string, sections: object[]) => ({ title, slug, summary: 'Resumen sintético', body: lexical('Cuerpo sintético'),
      seo: { title, description: 'Descripción sintética', indexIntent: 'noindex' }, sections })
    const heading = (text: string, hidden = false) => ({ blockType: 'heading', text, hidden })
    const publishPage = async (siteId: string, title: string, slug: string, sections: object[]) => {
      const created = await post('/api/pages/editorial', { action: 'create', siteId, content: { title } })
      const edited = await post('/api/pages/editorial', { action: 'edit', id: created.id, expectedVersion: created.version, content: full(title, slug, sections) })
      const published = await post('/api/pages/editorial', { action: 'publish-direct', id: edited.id, expectedVersion: edited.version })
      return { id: String(published.id), version: String(published.version) }
    }
    const number = (cells: string[] | undefined, at: number) => Number(cells?.[at] ?? 0)

    const before = await usage()
    await activate('illapa-es')
    // P1: sólo trabajo, dos instancias (una oculta) cuentan una página.
    const created = await post('/api/pages/editorial', { action: 'create', siteId: 'illapa-es', content: { title: `Uso borrador ${stamp}`, slug: `uso-borrador-${stamp}`, sections: [heading('A', true), heading('B')] } })
    expect(created.state).toBe('draft')
    // P2: publicada con la instancia. P3: publicada con la instancia y luego retirada del trabajo.
    await publishPage('illapa-es', `Uso publicada ${stamp}`, `uso-publicada-${stamp}`, [heading('C')])
    const retired = await publishPage('illapa-es', `Uso retirada ${stamp}`, `uso-retirada-${stamp}`, [heading('D')])
    await post('/api/pages/editorial', { action: 'edit', id: retired.id, expectedVersion: retired.version, content: full(`Uso retirada ${stamp}`, `uso-retirada-${stamp}`, []) })
    // P5: only a hidden instance; it still counts.
    await post('/api/pages/editorial', { action: 'create', siteId: 'illapa-es', content: { title: `Uso oculta ${stamp}`, slug: `uso-oculta-${stamp}`, sections: [heading('F', true)] } })
    await activate('illapa-en')
    await post('/api/pages/editorial', { action: 'create', siteId: 'illapa-en', content: { title: `Uso en ${stamp}`, slug: `uso-en-${stamp}`, sections: [heading('E')] } })

    const publishTemplate = async (title: string, slots: { type: string; label: string }[]) => {
      const template = await post('/api/templates/command', { action: 'create', content: { title, mode: 'flexible', slots } })
      const impact = (await (await context.request.get(`/api/templates/workspace?id=${template.id}`)).json()).selected.impact.hash
      await post('/api/templates/command', { action: 'publish', id: template.id, expectedRevision: template.revision, direct: true, impactHash: impact })
      return String(template.id)
    }
    // T1: sólo borrador con dos espacios. T2: publicada y luego retirado el espacio de trabajo. T3: publicada sin cambios.
    const draftOnly = `Uso plantilla borrador ${stamp}`, retiredSlot = `Uso plantilla retirada ${stamp}`, steady = `Uso plantilla estable ${stamp}`
    await post('/api/templates/command', { action: 'create', content: { title: draftOnly, mode: 'flexible', slots: [{ type: 'heading', label: 'H1' }, { type: 'heading', label: 'H2' }] } })
    const second = await publishTemplate(retiredSlot, [{ type: 'heading', label: 'Título' }, { type: 'faq', label: 'Dudas' }])
    await publishTemplate(steady, [{ type: 'heading', label: 'Título' }])
    const selected = (await (await context.request.get(`/api/templates/workspace?id=${second}`)).json()).selected as { revision: number; structure: { slots: { slotId: string; type: string }[] } }
    await post('/api/templates/command', { action: 'edit', id: second, expectedRevision: selected.revision,
      content: { title: retiredSlot, mode: 'flexible', slots: [{ slotId: selected.structure.slots.find(slot => slot.type === 'faq')!.slotId, label: 'Dudas' }] } })

    const after = await usage()
    // Páginas: columnas «revisión de trabajo» y «versión publicada vigente» por sitio.
    expect(number(after.sites['illapa-es'], 0) - number(before.sites['illapa-es'], 0), 'es · trabajo: borrador, publicada y solo-oculta (la retirada ya no lo contiene)').toBe(3)
    expect(number(after.sites['illapa-es'], 1) - number(before.sites['illapa-es'], 1), 'es · publicadas: la publicada y la retirada del trabajo').toBe(2)
    expect(number(after.sites['illapa-en'], 0) - number(before.sites['illapa-en'], 0), 'en · trabajo').toBe(1)
    expect(number(after.sites['illapa-en'], 1) - number(before.sites['illapa-en'], 1), 'en · sin publicación').toBe(0)
    // Plantillas: espacios en la revisión de trabajo y en la versión publicada vigente.
    expect(after.templates[draftOnly]).toEqual(['2', 'Sin publicar'])
    expect(after.templates[retiredSlot]).toEqual(['0', '1 (v1)'])
    expect(after.templates[steady]).toEqual(['1', '1 (v1)'])
  } finally { await context.close() }
})

test('el selector de componentes filtra los tipos compatibles sin alterar orden ni selección', async ({ browser }) => {
  const context = await signIn(browser, 'admin')
  try {
    const page = await context.newPage()
    await page.goto('/admin/plantillas?vista=nuevo')
    await waitForAdminShell(page) // la selección automática del primer sitio recarga una vez
    const insertion = page.getByTestId('component-insertion')
    await expect(insertion).toBeVisible()
    const filter = insertion.getByRole('searchbox', { name: 'Buscar componente' })
    const type = insertion.getByLabel('Tipo de componente', { exact: true })
    const labels = () => type.locator('option').allTextContents()
    const all = await labels()
    expect(all.length).toBeGreaterThanOrEqual(5)

    await filter.fill('pregun')
    expect(await labels()).toEqual(['Preguntas frecuentes'])
    await expect(insertion.getByRole('status')).toHaveText(`1 de ${all.length} componentes coinciden.`)
    await insertion.getByRole('button', { name: 'Añadir componente a la plantilla', exact: true }).click()
    await expect(page.locator('.template-slots > li')).toHaveCount(1)
    await expect(page.locator('.template-slots > li legend')).toContainText('Preguntas frecuentes')
    // Sin distinguir mayúsculas ni acentos: «video» encuentra «Vídeo».
    await filter.fill('VIDEO')
    const found = await labels()
    expect(found).toContain('Vídeo')
    expect(found.length).toBeLessThan(all.length)
    expect(found, 'el orden del registro se conserva').toEqual(all.filter(label => found.includes(label)))
    // Sin coincidencias no hay nada que añadir.
    await filter.fill(`zzz-${stamp}`)
    await expect(insertion.getByRole('status')).toHaveText('Ningún componente coincide con la búsqueda.')
    await expect(insertion.getByRole('button', { name: 'Añadir componente a la plantilla', exact: true })).toBeDisabled()
    // Vaciar el filtro restituye el catálogo completo, en el mismo orden.
    await filter.fill('')
    expect(await labels()).toEqual(all)
    // Una selección que el filtro excluye cede ante el primer resultado visible.
    await type.selectOption({ label: 'Tabla' })
    await filter.fill('imag')
    const visible = await labels()
    expect(visible).not.toContain('Tabla')
    await insertion.getByRole('button', { name: 'Añadir componente a la plantilla', exact: true }).click()
    await expect(page.locator('.template-slots > li').last().locator('legend')).toContainText(visible[0])
    // Pulsar Enter en el filtro no envía formularios ni cambia de vista.
    await filter.press('Enter')
    await expect(page).toHaveURL(/vista=nuevo/)
  } finally { await context.close() }
})
