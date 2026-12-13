import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { dropOn, moveRow, moveInGroup } from '../src/editorial/composition/reorder.ts'
import { resolveComposition } from '../src/editorial/composition/resolve.ts'
import { slotSchemaVersion } from '../src/editorial/composition/model.ts'

// HU-03 (RF-08, RF-11) · Mover un componente es reordenar `sections`: lo usan
// por igual los botones (Subir, Bajar, Mover al final) y el arrastre.

const row = (label, extra = {}) => ({ blockType: 'heading', instanceId: randomUUID(), label, ...extra })
const labels = rows => rows.map(item => item.label)

test('moveRow: sube, baja y lleva al final desplazando a los demás, sin intercambiar', () => {
  const rows = ['a', 'b', 'c', 'd'].map(label => row(label))
  assert.deepEqual(labels(moveRow(rows, 2, 1)), ['a', 'c', 'b', 'd'])
  assert.deepEqual(labels(moveRow(rows, 1, 2)), ['a', 'c', 'b', 'd'])
  assert.deepEqual(labels(moveRow(rows, 0, 3)), ['b', 'c', 'd', 'a'])
  assert.deepEqual(labels(moveRow(rows, 3, 0)), ['d', 'a', 'b', 'c'])
  assert.deepEqual(labels(rows), ['a', 'b', 'c', 'd'], 'el array original no se modifica')
  assert.equal(moveRow(rows, 0, 3)[3], rows[0], 'las filas son las mismas, no copias')
})

test('moveRow: sin cambio de posición o con índices no válidos devuelve el mismo array', () => {
  const rows = ['a', 'b', 'c'].map(label => row(label))
  for (const [from, to] of [[1, 1], [-1, 0], [0, 3], [3, 0], [0.5, 1], [0, Number.NaN]]) assert.equal(moveRow(rows, from, to), rows, `${from} → ${to}`)
})

test('moveInGroup: el grupo se reordena en sus mismas posiciones y las demás filas no se mueven', () => {
  // Posiciones 1, 3 y 4 son un grupo (misma ubicación); 0, 2 y 5 pertenecen a otros.
  const rows = ['slot', 'x', 'otro', 'y', 'z', 'fin'].map(label => row(label))
  const group = [1, 3, 4]
  assert.deepEqual(labels(moveInGroup(rows, group, 0, 2)), ['slot', 'y', 'otro', 'z', 'x', 'fin'])
  assert.deepEqual(labels(moveInGroup(rows, group, 2, 0)), ['slot', 'z', 'otro', 'x', 'y', 'fin'])
  assert.deepEqual(labels(moveInGroup(rows, group, 1, 0)), ['slot', 'y', 'otro', 'x', 'z', 'fin'])
  assert.deepEqual(labels(rows), ['slot', 'x', 'otro', 'y', 'z', 'fin'])
  for (const [from, to] of [[0, 0], [0, 3], [-1, 1], [3, 0]]) assert.equal(moveInGroup(rows, group, from, to), rows)
  assert.equal(moveInGroup(rows, [1, 9], 0, 1), rows, 'un grupo con posiciones inexistentes no mueve nada')
  assert.equal(moveInGroup(rows, [3, 1], 0, 1), rows, 'el grupo va en el orden guardado')
})

test('el orden efectivo de una página libre es el del movimiento', () => {
  const rows = ['uno', 'dos', 'tres'].map(label => row(label))
  const moved = moveRow(rows, 0, 2)
  assert.deepEqual(labels(resolveComposition({ pageId: '1', sections: moved, template: null }).entries.map(entry => entry.row)), ['dos', 'tres', 'uno'])
})

test('con plantilla: el movimiento reordena la ubicación y nunca la posición de los componentes de plantilla', () => {
  const [intro, faq] = [randomUUID(), randomUUID()]
  const slot = (slotId, type, label) => ({ slotId, type, schemaVersion: slotSchemaVersion(type), label })
  const template = { id: '7', version: 1, structure: { mode: 'flexible', slots: [slot(intro, 'heading', 'Intro'), slot(faq, 'faq', 'FAQ')] } }
  const rows = [
    row('intro', { slot: intro }),
    row('a', { placement: 'after', anchor: intro }),
    row('fin', { placement: 'end' }),
    row('b', { placement: 'after', anchor: intro }),
    { blockType: 'faq', instanceId: randomUUID(), label: 'faq', slot: faq },
    row('c', { placement: 'after', anchor: intro }),
  ]
  const order = sections => labels(resolveComposition({ pageId: '1', sections, template }).entries.map(entry => entry.row))
  assert.deepEqual(order(rows), ['intro', 'a', 'b', 'c', 'faq', 'fin'])
  const moved = moveInGroup(rows, [1, 3, 5], 0, 2)
  assert.deepEqual(order(moved), ['intro', 'b', 'c', 'a', 'faq', 'fin'])
  assert.deepEqual(labels(moved), ['intro', 'b', 'fin', 'c', 'faq', 'a'], 'las filas ajenas al grupo conservan su índice')
})

test('dropOn: un destino que no es un componente de la lista (-1, defensa) es cancelar, nunca mover; en su sitio no cambia de índice', () => {
  assert.deepEqual(dropOn(0, 2), { from: 0, to: 2 })
  assert.deepEqual(dropOn(1, 1), { from: 1, to: 1 }, 'en su sitio: lo anuncia el editor como «Soltado sin cambios»')
  assert.equal(dropOn(0, -1), null, 'destino ajeno a la lista')
  assert.equal(dropOn(-1, 0), null, 'un componente que ya no está en la lista')
  assert.equal(dropOn(Number.NaN, 0), null)
})
