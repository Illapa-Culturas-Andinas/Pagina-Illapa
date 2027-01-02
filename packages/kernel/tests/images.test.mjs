import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cropTo, focusOf, imagePath, isImageId, readImagePath } from '../dist/images.js'

const id = '0123456789abcdef'

test('la dirección lleva mercado y nombre, y la imagen se reconoce solo por su identificador', () => {
  assert.equal(imagePath('es', 'camino-inca', id, 1920), `/es/camino-inca-${id}-1920.webp`)
  for (const path of [imagePath('es', 'camino-inca', id, 720), imagePath('pt', 'trilha-inca', id, 720)])
    assert.deepEqual(readImagePath(path), { id, frame: null, width: 720 })
  assert.deepEqual(
    readImagePath(imagePath('en', '', id, 480)),
    { id, frame: null, width: 480 },
    'sin nombre también vale',
  )
  // Un nombre que acaba como un recorte no se confunde con él.
  const cut = imagePath('es', 'oferta-2x1', id, 720, '3x4')
  assert.equal(cut, `/es/oferta-2x1-${id}-3x4-720.webp`)
  assert.deepEqual(readImagePath(cut), { id, frame: '3x4', width: 720 })
  assert.equal(readImagePath(imagePath('es', 'oferta-2x1', id, 720)).frame, null)
})

test('nada que no sea una dirección de imagen llega al disco', () => {
  for (const path of [
    `/es/../${id}-720.webp`,
    `/es/${id}-720.jpg`,
    `/es/a/${id}-720.webp`,
    `/es/${id}-0.webp`,
    `/es/${id}-9x9-720.webp`,
    `/${id}-720.webp`,
    '/',
  ])
    assert.equal(readImagePath(path), null, path)
  assert.equal(isImageId(id), true)
  for (const value of [undefined, '../etc', `${id}0`]) assert.equal(isImageId(value), false)
})

test('un recorte es lo más grande que cabe, con el punto de interés dentro', () => {
  assert.deepEqual(focusOf(undefined, 'x'), { x: 50, y: 50 })
  assert.deepEqual(focusOf(0, 101), { x: 0, y: 50 })
  assert.deepEqual(cropTo(1600, 800, 3 / 4, focusOf(100, 0)), { width: 600, height: 800, left: 1000, top: 0 })
  assert.deepEqual(cropTo(800, 1600, 2, focusOf(50, 50)), { width: 800, height: 400, left: 0, top: 600 })
  for (const x of [0, 33, 85, 100]) {
    const { left, width } = cropTo(1901, 900, 1, focusOf(x, 50))
    assert.ok(left >= 0 && left + width <= 1901 && left <= (1901 * x) / 100 && left + width >= (1901 * x) / 100)
  }
})
