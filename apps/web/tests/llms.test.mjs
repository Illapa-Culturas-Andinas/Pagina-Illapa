import assert from 'node:assert/strict'
import { test } from 'node:test'
import { llmsText } from '../src/lib/llms.ts'

test('llms.txt resume el sitio con su menú, su pie y sus idiomas, sin repetir enlaces', () => {
  const text = llmsText({
    siteId: 'acme-es',
    name: 'Acme',
    locale: 'es',
    tagline: 'Viajes\npor el Perú',
    menu: [{ label: 'Tours', url: '/tours/', children: [{ label: 'Camino [Inca]', url: '/tours/camino-inca/' }] }],
    secondaryMenu: [],
    footer: {
      columns: [
        {
          title: 'Empresa',
          links: [
            { label: 'Tours', url: '/tours/' },
            { label: 'Nosotros', url: '/nosotros/' },
            { label: 'Llamar', url: 'tel:+51' },
          ],
        },
        { title: 'Vacía', links: [{ label: 'Arriba', url: '#top' }] },
      ],
    },
    contact: { email: 'ventas@acme.test' },
    social: [],
    markets: [
      { siteId: 'acme-es', locale: 'es', name: 'Acme', url: 'https://acme.test/es/' },
      { siteId: 'acme-en', locale: 'en', name: 'Acme English', url: 'https://acme.test' },
    ],
  })
  assert.equal(
    text,
    `# Acme

> Viajes por el Perú

## Tours

- [Tours](https://acme.test/es/tours/)
- [Camino Inca](https://acme.test/es/tours/camino-inca/)

## Empresa

- [Nosotros](https://acme.test/es/nosotros/)

## Idioma

- [Acme English](https://acme.test)

## Contáctenos

- ventas@acme.test
`,
  )
})
