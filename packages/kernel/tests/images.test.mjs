import assert from 'node:assert/strict'
import { test } from 'node:test'
import { imagePath, isImageId, readImagePath } from '../dist/images.js'

const id = '0123456789abcdef'

test('la dirección lleva mercado y nombre, y la imagen se reconoce solo por su identificador', () => {
  assert.equal(imagePath('es', 'camino-inca', id, 1920), `/es/camino-inca-${id}-1920.webp`)
  for (const path of [imagePath('es', 'camino-inca', id, 720), imagePath('pt', 'trilha-inca', id, 720)])
    assert.deepEqual(readImagePath(path), { id, width: 720 })
  assert.deepEqual(readImagePath(imagePath('en', '', id, 480)), { id, width: 480 }, 'sin nombre también vale')
})

test('nada que no sea una dirección de imagen llega al disco', () => {
  for (const path of [
    `/es/../${id}-720.webp`,
    `/es/${id}-720.jpg`,
    `/es/a/${id}-720.webp`,
    `/es/${id}-0.webp`,
    `/${id}-720.webp`,
    '/',
  ])
    assert.equal(readImagePath(path), null, path)
  assert.equal(isImageId(id), true)
  for (const value of [undefined, '../etc', `${id}0`]) assert.equal(isImageId(value), false)
})
