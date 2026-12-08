import assert from 'node:assert/strict'
import test from 'node:test'
import {
  navigationTree, locate, visibleKeys, trail, backTarget, listingAfterSiteChange, findEntry,
} from '../src/admin/navigation/tree.ts'
import { editorialHref, parseEditorialLocation } from '../src/admin/navigation/editorialUrl.ts'

/** TER-43 · Unidad 0. Contrato de URL acordado: cada submódulo declarado en el
 * árbol único con su destino exacto. Las unidades posteriores implementan las
 * vistas por dentro sin cambiar estas direcciones. */
const contract = {
  Usuarios: {
    'Todos los usuarios': '/admin/collections/users',
    'Roles y permisos': '/admin/collections/authorization-roles',
    'Accesos por sitio': '/admin/collections/site-memberships',
    'Permisos globales': '/admin/collections/global-grants',
    'Consultar permisos': '/admin/personas/consulta',
    'Auditoría de accesos': '/admin/personas/auditoria',
  },
  Categorías: {
    'Todas las categorías': '/admin/editorial?modulo=categorias',
    'Crear categoría': '/admin/editorial?modulo=categorias&vista=nuevo',
    Etiquetas: '/admin/editorial?modulo=categorias&coleccion=tags',
  },
  Páginas: {
    'Todas las páginas': '/admin/editorial?modulo=paginas',
    'Crear página': '/admin/editorial?modulo=paginas&vista=nuevo',
    Borradores: '/admin/editorial?modulo=paginas&estado=draft',
    'En revisión': '/admin/editorial?modulo=paginas&estado=in-review',
    Publicadas: '/admin/editorial?modulo=paginas&estado=published',
  },
  Plantillas: {
    'Todas las plantillas': '/admin/plantillas',
    'Crear plantilla': '/admin/plantillas?vista=nuevo',
    'Crear desde página': '/admin/plantillas?vista=desde-pagina',
    'Revisión y publicación': '/admin/plantillas?vista=revision',
  },
  Componentes: {
    'Catálogo global': '/admin/componentes',
    'Versiones y compatibilidad': '/admin/componentes?vista=versiones',
    'Uso y dependencias': '/admin/componentes?vista=uso',
  },
  Configuración: {
    'Sitios y mercados': '/admin/collections/sites',
    'Identidad del sitio': '/admin/editorial?modulo=ajustes&seccion=identidad',
    'Menús y navegación': '/admin/editorial?modulo=ajustes&seccion=menus',
    'Encabezado y pie': '/admin/editorial?modulo=ajustes&seccion=encabezado-pie',
    'Contacto y redes': '/admin/editorial?modulo=ajustes&seccion=contacto',
    SEO: '/admin/editorial?modulo=ajustes&seccion=seo',
    'Biblioteca de medios': '/admin/medios',
    'Políticas editoriales': '/admin/collections/editorial-policies',
    'Tipos y campos personalizados': '/admin/collections/declarative-definitions',
    'Contenido heredado': '/admin/editorial?modulo=heredado',
  },
}

/** Réplica de la derivación de servidor (navigation/authority.ts) a partir de la lista compartida de plantillas. */
const authorityOf = ({ administrator = false, global = [], site = [] }) => ({ administrator, global, site, templates: {
  any: ['templates.manage', 'templates.review', 'templates.publish'].some(capability => global.includes(capability)),
  manage: global.includes('templates.manage'), review: global.includes('templates.review'), publish: global.includes('templates.publish') } })
const none = authorityOf({})
const allGlobal = ['sites.manage', 'declarative.manage', 'templates.manage', 'templates.review', 'templates.publish', 'users.manage', 'roles.manage', 'memberships.manage', 'audit.read']
const allSite = ['pages.read', 'pages.create', 'pages.update', 'pages.submit', 'pages.review', 'pages.approve', 'pages.publish', 'pages.publish.direct', 'categories.manage', 'media.read', 'media.manage', 'media.review', 'media.publish', 'settings.manage', 'policies.manage', 'declarative.exposure']
const administrator = authorityOf({ administrator: true, global: allGlobal, site: allSite })
const editor = authorityOf({ site: ['pages.read', 'pages.create', 'pages.update', 'pages.submit', 'categories.manage', 'media.read', 'media.manage'] })
const at = href => new URL(href, 'http://cms.test')
function authorityTitles(authority) {
  const keys = visibleKeys(authority)
  return navigationTree.filter(module => keys.has(module.key)).map(module => ({
    [module.title]: module.entries.filter(entry => keys.has(entry.key)).map(entry => entry.title),
  }))
}

test('el árbol único declara cada módulo y submódulo del contrato de URL, en orden', () => {
  assert.deepEqual(navigationTree.map(module => module.title), Object.keys(contract))
  for (const navModule of navigationTree) {
    assert.deepEqual(Object.fromEntries(navModule.entries.map(entry => [entry.title, entry.href])), contract[navModule.title], navModule.title)
  }
  const keys = navigationTree.flatMap(module => [module.key, ...module.entries.flatMap(entry => [entry.key, ...(entry.children ?? []).map(child => child.key)])])
  assert.equal(new Set(keys).size, keys.length, 'claves únicas')
})

test('las delegaciones, registros y exposiciones quedan bajo su responsabilidad en Configuración', () => {
  const policies = findEntry('configuracion.politicas')
  assert.deepEqual(policies.children.map(child => [child.title, child.href]), [['Delegaciones de políticas', '/admin/collections/policy-delegations']])
  const definitions = findEntry('configuracion.tipos')
  assert.deepEqual(definitions.children.map(child => [child.title, child.href]), [
    ['Registros declarativos', '/admin/collections/declarative-entries'],
    ['Exposición de registros', '/admin/collections/declarative-exposures'],
  ])
})

test('cada submódulo se reconoce como activo en su propia dirección', () => {
  for (const navModule of navigationTree) for (const entry of navModule.entries) for (const item of [entry, ...(entry.children ?? [])]) {
    const found = locate(at(item.href))
    assert.equal(found?.module.key, navModule.key, item.href)
    assert.equal(found?.entry?.key, item.key, item.href)
    assert.equal(found?.record, null, item.href)
  }
})

test('la coincidencia combina ruta y consulta, y reconoce registros por ruta o por parámetro', () => {
  const cases = [
    ['/admin/editorial', 'paginas.todas', null],
    ['/admin/editorial?modulo=paginas&estado=draft&id=5', 'paginas.borradores', { id: '5' }],
    ['/admin/editorial?modulo=paginas&id=9&pagina=3', 'paginas.todas', { id: '9' }],
    ['/admin/editorial?modulo=categorias&coleccion=tags&id=3', 'categorias.etiquetas', { id: '3' }],
    ['/admin/editorial?modulo=categorias&coleccion=categories', 'categorias.todas', null],
    ['/admin/editorial?modulo=ajustes', 'configuracion.identidad', null],
    ['/admin/editorial?modulo=ajustes&seccion=seo', 'configuracion.seo', null],
    ['/admin/editorial?modulo=heredado&coleccion=tours&id=2', 'configuracion.heredado', { id: '2' }],
    ['/admin/collections/users/12', 'usuarios.todos', { id: '12' }],
    ['/admin/collections/users/create', 'usuarios.todos', { creating: true }],
    ['/admin/collections/users/12/versions', 'usuarios.todos', { id: '12' }],
    ['/admin/collections/policy-delegations/4', 'configuracion.politicas.delegaciones', { id: '4' }],
    ['/admin/collections/declarative-entries', 'configuracion.tipos.registros', null],
    ['/admin/plantillas?id=7', 'plantillas.todas', { id: '7' }],
    ['/admin/plantillas?vista=revision&id=7', 'plantillas.revision', { id: '7' }],
    ['/admin/componentes?vista=uso', 'componentes.uso', null],
    ['/admin/personas/consulta?email=a%40b.test', 'usuarios.consulta', null],
    ['/admin/medios', 'configuracion.medios', null],
  ]
  for (const [href, key, record] of cases) {
    const found = locate(at(href))
    assert.equal(found?.entry?.key, key, href)
    assert.deepEqual(found?.record, record, href)
  }
  // Un identificador no numérico nunca se interpreta como registro.
  assert.equal(locate(at('/admin/editorial?modulo=paginas&id=abc')).record, null)
  // Una colección ajena al árbol y la portada no pertenecen a ningún submódulo.
  assert.equal(locate(at('/admin/collections/unknown/1')), null)
  assert.equal(locate(at('/admin')), null)
  // Las portadas de módulo se reconocen sin submódulo activo.
  assert.deepEqual([locate(at('/admin/personas')).module.key, locate(at('/admin/personas')).entry], ['usuarios', null])
  assert.deepEqual([locate(at('/admin/configuracion')).module.key, locate(at('/admin/configuracion')).entry], ['configuracion', null])
})

test('la visibilidad se calcula sobre un único objeto de autoridad y deniega por defecto', () => {
  assert.equal(visibleKeys(none).size, 0)
  assert.deepEqual(authorityTitles(editor), [
    { Categorías: ['Todas las categorías', 'Crear categoría', 'Etiquetas'] },
    { Páginas: ['Todas las páginas', 'Crear página', 'Borradores', 'En revisión', 'Publicadas'] },
    { Componentes: ['Catálogo global', 'Versiones y compatibilidad'] },
    { Configuración: ['Identidad del sitio', 'Menús y navegación', 'Encabezado y pie', 'Contacto y redes', 'SEO', 'Biblioteca de medios', 'Tipos y campos personalizados', 'Contenido heredado'] },
  ])
  // Un revisor sin capacidad de creación no ve las entradas de creación.
  const reviewer = authorityOf({ site: ['pages.read', 'pages.review', 'pages.approve'] })
  assert.equal(visibleKeys(reviewer).has('paginas.crear'), false)
  assert.equal(visibleKeys(reviewer).has('categorias.crear'), false)
  // Auditoría puede consultar las cuentas y los roles, pero no administrar sus asignaciones.
  assert.deepEqual(authorityTitles(authorityOf({ global: ['audit.read'] })), [
    { Usuarios: ['Todos los usuarios', 'Roles y permisos', 'Consultar permisos', 'Auditoría de accesos'] },
  ])
  // Autoridad global de plantillas sin capacidades de sitio: Plantillas y Componentes.
  assert.deepEqual(authorityTitles(authorityOf({ global: ['templates.review'] })), [
    { Plantillas: ['Todas las plantillas', 'Revisión y publicación'] },
    { Componentes: ['Catálogo global', 'Versiones y compatibilidad', 'Uso y dependencias'] },
  ])
  // Una capacidad de sitio nunca concede autoridad global sobre plantillas.
  assert.equal(visibleKeys(authorityOf({ site: allSite })).has('plantillas'), false)
  assert.equal(visibleKeys(authorityOf({ site: allSite })).has('usuarios'), false)
  const all = visibleKeys(administrator)
  for (const navModule of navigationTree) {
    assert.ok(all.has(navModule.key), navModule.key)
    for (const entry of navModule.entries) assert.ok(all.has(entry.key), entry.key)
  }
  assert.ok(all.has('configuracion.politicas.delegaciones'))
})

test('los breadcrumbs reflejan la pantalla real y solo enlazan destinos autorizados', () => {
  const visible = visibleKeys(editor)
  assert.deepEqual(trail(at('/admin/editorial?modulo=paginas&estado=draft&id=5'), visible, 'Guía de Cusco'), [
    { title: 'Inicio', href: '/admin' },
    { title: 'Páginas', href: '/admin/editorial?modulo=paginas' },
    { title: 'Borradores', href: '/admin/editorial?modulo=paginas&estado=draft' },
    { title: 'Guía de Cusco', href: null },
  ])
  assert.deepEqual(trail(at('/admin/editorial?modulo=paginas&vista=nuevo'), visible, null).map(crumb => crumb.title), ['Inicio', 'Páginas', 'Crear página'])
  assert.equal(trail(at('/admin/editorial?modulo=paginas&vista=nuevo'), visible, null).at(-1).href, null)
  // Sin título aportado por la vista se identifica el registro sin inventar datos.
  assert.deepEqual(trail(at('/admin/collections/users/12'), visibleKeys(administrator), null).map(crumb => crumb.title), ['Inicio', 'Usuarios', 'Todos los usuarios', 'Registro #12'])
  assert.deepEqual(trail(at('/admin/collections/users/create'), visibleKeys(administrator), null).map(crumb => crumb.title), ['Inicio', 'Usuarios', 'Todos los usuarios', 'Nuevo registro'])
  assert.deepEqual(trail(at('/admin/collections/policy-delegations/4'), visibleKeys(administrator), 'Delegación ES').map(crumb => crumb.title),
    ['Inicio', 'Configuración', 'Políticas editoriales', 'Delegaciones de políticas', 'Delegación ES'])
  assert.equal(trail(at('/admin/personas'), visibleKeys(administrator), null).at(-1).title, 'Usuarios')
  // Un destino no autorizado aparece como texto, nunca como enlace.
  const denied = trail(at('/admin/collections/users/12'), visibleKeys(editor), null)
  assert.ok(denied.every(crumb => crumb.title === 'Inicio' || crumb.href === null))
  assert.deepEqual(trail(at('/admin'), visible, null), [{ title: 'Inicio', href: null }])
})

test('el regreso contextual conduce al listado autorizado y no a rutas arbitrarias', () => {
  const visible = visibleKeys(editor)
  // Registro abierto desde un listado filtrado: vuelve al mismo listado con sus filtros saneados.
  assert.deepEqual(backTarget(at('/admin/editorial?modulo=paginas&estado=draft&pagina=2&q=cusco&id=5'), visible),
    { title: 'Borradores', href: '/admin/editorial?modulo=paginas&estado=draft&pagina=2&q=cusco' })
  assert.deepEqual(backTarget(at('/admin/editorial?modulo=paginas&categoria=3&modalidad=plantilla&id=5'), visible),
    { title: 'Todas las páginas', href: '/admin/editorial?modulo=paginas&categoria=3&modalidad=plantilla' })
  // URL directa con parámetros hostiles: se descartan, nunca se redirige fuera del árbol.
  assert.deepEqual(backTarget(at('/admin/editorial?modulo=paginas&id=5&pagina=-1&next=https://evil.test&q=' + 'x'.repeat(500)), visible),
    { title: 'Todas las páginas', href: '/admin/editorial?modulo=paginas' })
  assert.deepEqual(backTarget(at('/admin/editorial?modulo=paginas&vista=nuevo'), visible), { title: 'Páginas', href: '/admin/editorial?modulo=paginas' })
  assert.deepEqual(backTarget(at('/admin/editorial?modulo=categorias&coleccion=tags&id=3'), visible), { title: 'Etiquetas', href: '/admin/editorial?modulo=categorias&coleccion=tags' })
  assert.deepEqual(backTarget(at('/admin/editorial?modulo=paginas&estado=published'), visible), { title: 'Páginas', href: '/admin/editorial?modulo=paginas' })
  assert.deepEqual(backTarget(at('/admin/collections/users/12'), visibleKeys(administrator)), { title: 'Todos los usuarios', href: '/admin/collections/users' })
  assert.deepEqual(backTarget(at('/admin/collections/policy-delegations/4'), visibleKeys(administrator)), { title: 'Delegaciones de políticas', href: '/admin/collections/policy-delegations' })
  assert.deepEqual(backTarget(at('/admin/collections/policy-delegations'), visibleKeys(administrator)), { title: 'Políticas editoriales', href: '/admin/collections/editorial-policies' })
  assert.deepEqual(backTarget(at('/admin/plantillas?id=7&vista=revision'), visibleKeys(administrator)), { title: 'Revisión y publicación', href: '/admin/plantillas?vista=revision' })
  assert.deepEqual(backTarget(at('/admin/collections/authorization-roles'), visibleKeys(administrator)), { title: 'Usuarios', href: '/admin/personas' })
  // El listado principal de un módulo no tiene un nivel superior dentro del módulo.
  assert.equal(backTarget(at('/admin/editorial?modulo=paginas'), visible), null)
  assert.equal(backTarget(at('/admin/personas'), visibleKeys(administrator)), null)
  // Sin autorización sobre el listado se usa el destino autorizado más cercano.
  assert.deepEqual(backTarget(at('/admin/collections/users/12'), visibleKeys(editor)), { title: 'Inicio', href: '/admin' })
})

test('cambiar de sitio con un registro abierto lleva al listado del módulo y no toca los módulos globales', () => {
  assert.equal(listingAfterSiteChange(at('/admin/editorial?modulo=paginas&estado=draft&pagina=3&id=5')), '/admin/editorial?modulo=paginas&estado=draft')
  assert.equal(listingAfterSiteChange(at('/admin/editorial?modulo=paginas&vista=nuevo')), '/admin/editorial?modulo=paginas')
  assert.equal(listingAfterSiteChange(at('/admin/editorial?modulo=categorias&coleccion=tags&id=3')), '/admin/editorial?modulo=categorias&coleccion=tags')
  assert.equal(listingAfterSiteChange(at('/admin/collections/editorial-policies/8')), '/admin/collections/editorial-policies')
  assert.equal(listingAfterSiteChange(at('/admin/plantillas?id=7')), '/admin/plantillas?id=7')
  assert.equal(listingAfterSiteChange(at('/admin/componentes?vista=uso')), '/admin/componentes?vista=uso')
  assert.equal(listingAfterSiteChange(at('/admin/collections/users/12')), '/admin/collections/users/12')
  assert.equal(listingAfterSiteChange(at('/admin/editorial?modulo=paginas&q=lima')), '/admin/editorial?modulo=paginas&q=lima')
})

test('el estado editorial en la URL es recargable, saneado y estable', () => {
  const state = parseEditorialLocation(new URLSearchParams('modulo=paginas&estado=in-review&pagina=2&q=%20Cusco%20&id=14'))
  assert.deepEqual(state, { modulo: 'paginas', coleccion: null, id: '14', vista: null, pagina: 2, estado: 'in-review', q: 'Cusco', seccion: null, categoria: null, modalidad: null, padre: null })
  assert.equal(editorialHref(state), '/admin/editorial?modulo=paginas&estado=in-review&pagina=2&q=Cusco&id=14')
  assert.deepEqual(parseEditorialLocation(new URLSearchParams('modulo=desconocido&coleccion=users&id=1%3B&vista=borrar&pagina=0&estado=x&seccion=x')),
    { modulo: 'paginas', coleccion: null, id: null, vista: null, pagina: 1, estado: null, q: null, seccion: null, categoria: null, modalidad: null, padre: null })
  assert.deepEqual(parseEditorialLocation(new URLSearchParams('modulo=categorias&coleccion=tags&vista=nuevo&id=3')),
    { modulo: 'categorias', coleccion: 'tags', id: null, vista: 'nuevo', pagina: 1, estado: null, q: null, seccion: null, categoria: null, modalidad: null, padre: null }, 'vista=nuevo excluye un identificador')
  assert.equal(parseEditorialLocation(new URLSearchParams('modulo=paginas&coleccion=categories')).coleccion, null, 'la colección pertenece al módulo')
  assert.equal(editorialHref({ modulo: 'ajustes', seccion: 'contacto' }), '/admin/editorial?modulo=ajustes&seccion=contacto')
  assert.equal(editorialHref({ modulo: 'categorias', coleccion: 'tags', vista: 'nuevo' }), '/admin/editorial?modulo=categorias&coleccion=tags&vista=nuevo')
  assert.equal(editorialHref(parseEditorialLocation(new URLSearchParams('modulo=categorias&vista=nuevo&padre=8'))),
    '/admin/editorial?modulo=categorias&vista=nuevo&padre=8')
  assert.equal(parseEditorialLocation(new URLSearchParams('modulo=categorias&padre=8&id=3')).padre, null)
})
