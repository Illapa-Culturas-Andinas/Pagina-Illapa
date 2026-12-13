import assert from 'node:assert/strict'
import test from 'node:test'
import { HistoryModel } from '../src/admin/navigation/historyModel.ts'
import { worst, leaveDecision, reportLeaveDecision, siteChangeEvent } from '../src/admin/navigation/leaveDecision.ts'
import { filterTypes, filterThreshold } from '../src/admin/composition/filterTypes.ts'

/** H1/M2/M3 de la auditoría externa del PR #29: reglas puras que el navegador
 * real ejercita en test/panel/{write-protection,history-guard,components}.spec.ts. */

test('la decisión de salida prefiere siempre la más grave: BUSY > DIRTY > CLEAN', () => {
  assert.equal(worst('CLEAN', 'DIRTY'), 'DIRTY')
  assert.equal(worst('DIRTY', 'BUSY'), 'BUSY')
  assert.equal(worst('BUSY', 'DIRTY'), 'BUSY')
  assert.equal(worst('BUSY', 'CLEAN'), 'BUSY')
  assert.equal(worst('CLEAN', 'CLEAN'), 'CLEAN')
})

test('la consulta agrega a todos los guardias montados y no es cancelable', () => {
  const listeners = []
  const target = {
    addEventListener: (_name, listener) => listeners.push(listener),
    dispatchEvent: event => { for (const listener of listeners) listener(event); return !event.defaultPrevented },
  }
  globalThis.window = target
  globalThis.CustomEvent = class { constructor(name, init) { this.type = name; this.detail = init?.detail; this.defaultPrevented = false; this.cancelable = Boolean(init?.cancelable) } }
  try {
    assert.equal(leaveDecision(), 'CLEAN', 'sin guardias nada bloquea')
    target.addEventListener(siteChangeEvent, event => reportLeaveDecision(event, 'DIRTY'))
    assert.equal(leaveDecision(), 'DIRTY')
    target.addEventListener(siteChangeEvent, event => reportLeaveDecision(event, 'BUSY'))
    target.addEventListener(siteChangeEvent, event => reportLeaveDecision(event, 'CLEAN'))
    assert.equal(leaveDecision(), 'BUSY', 'una escritura en curso prevalece sobre cambios sin guardar')
  } finally { delete globalThis.window; delete globalThis.CustomEvent }
})

test('el modelo de historial deduce dirección y desplazamiento sin pushState', () => {
  const model = new HistoryModel('/a')
  model.push('/b'); model.push('/c')
  assert.deepEqual([model.index, model.entries.map(entry => entry.href)], [2, ['/a', '/b', '/c']])
  assert.equal(model.settle('/b'), -1)
  assert.equal(model.previous, 2)
  assert.equal(model.settle('/a'), -1)
  assert.equal(model.settle('/c'), 2, 'un salto de varias entradas conserva la distancia')
  assert.equal(model.entries.length, 3, 'recorrer no añade ni descarta entradas')
  model.settle('/b')
  model.replace('/b2')
  assert.deepEqual(model.entries.map(entry => entry.href), ['/a', '/b2', '/c'], 'replaceState sólo cambia la entrada actual')
  model.push('/d')
  assert.deepEqual(model.entries.map(entry => entry.href), ['/a', '/b2', '/d'], 'sólo un push descarta las entradas posteriores')
})

test('con claves de entrada las direcciones repetidas no son ambiguas', () => {
  const model = new HistoryModel('/derive', 'k0')
  model.push('/new', 'k1'); model.push('/derive', 'k2')
  assert.equal(model.settle('/new', 'k1'), -1)
  assert.equal(model.settle('/derive', 'k2'), 1, 'hacia delante, aunque /derive también sea la primera entrada')
  assert.equal(model.settle('/derive', 'k0'), -2)
  assert.equal(model.settle('/derive', 'k2'), 2)
  model.replace('/derive?x=1')
  assert.equal(model.entries[2].key, 'k2', 'replace conserva la clave')
})

test('una entrada desconocida se interpreta como un paso atrás', () => {
  const model = new HistoryModel('/b')
  assert.equal(model.settle('/before'), -1)
  assert.equal(model.index - model.previous, -1, 'the guard derives the traversal from the indexes')
  assert.deepEqual([model.index, model.entries.map(entry => entry.href)], [0, ['/before', '/b']])
  const inner = new HistoryModel('/a'); inner.push('/b')
  assert.equal(inner.settle('/unknown'), -1)
  assert.deepEqual([inner.index, inner.entries.map(entry => entry.href)], [0, ['/unknown', '/b']])
})

test('el filtro de componentes respeta orden y registro, ignora acentos y mayúsculas', () => {
  const types = [
    { slug: 'heading', label: 'Encabezado' }, { slug: 'rich-text', label: 'Texto enriquecido', description: 'Párrafos y listas' },
    { slug: 'faq', label: 'Preguntas frecuentes' }, { slug: 'video', label: 'Vídeo' }, { slug: 'gallery', label: 'Galería' },
  ]
  assert.ok(types.length >= filterThreshold)
  assert.equal(filterTypes(types, ''), types, 'sin búsqueda el registro se entrega intacto')
  assert.equal(filterTypes(types, '   '), types)
  assert.deepEqual(filterTypes(types, 'VIDEO').map(item => item.slug), ['video'])
  assert.deepEqual(filterTypes(types, 'galeria').map(item => item.slug), ['gallery'])
  assert.deepEqual(filterTypes(types, 'parrafos').map(item => item.slug), ['rich-text'], 'busca en la descripción')
  assert.deepEqual(filterTypes(types, 'e').map(item => item.slug), ['heading', 'rich-text', 'faq', 'video', 'gallery'], 'todas contienen «e»: se conserva el orden del registro')
  assert.deepEqual(filterTypes(types, 'ENRIQ').map(item => item.slug), ['rich-text'])
  assert.deepEqual(filterTypes(types, 'zzz'), [])
  assert.equal(filterTypes(types, 'faq')[0], types[2], 'devuelve los mismos objetos del registro')
})

