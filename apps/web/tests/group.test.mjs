import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rateFor } from '../src/lib/group.ts'

const single = [{ label: 'Desde 2 viajeros', price: 900 }]

test('hay precio de 2 a 12 personas; una sola persona se cotiza', () => {
  assert.equal(rateFor(single, 1), undefined)
  assert.equal(rateFor(single, 2), 900)
  assert.equal(rateFor(single, 12), 900)
  assert.equal(rateFor(single, 13), undefined)
})

test('con varios tramos vale el de mayor mínimo que el grupo alcance', () => {
  const tiers = [
    { label: '6 a más', price: 700 },
    { label: '2 viajeros', price: 900 },
    { label: '3-5 viajeros', price: 800 },
  ]
  assert.deepEqual(
    [2, 3, 5, 6, 12].map(size => rateFor(tiers, size)),
    [900, 800, 800, 700, 700],
  )
  assert.equal(rateFor([...tiers, { label: 'Privado', price: 1200 }], 2), undefined, 'un tramo sin mínimo se cotiza')
  assert.equal(rateFor([tiers[0], tiers[2]], 2), undefined, 'ningún tramo alcanza')
})
