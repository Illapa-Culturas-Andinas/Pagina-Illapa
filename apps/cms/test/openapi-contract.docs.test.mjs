// The documented examples and route lists must keep matching the executable contract.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import Ajv from 'ajv'
import { openapi } from '../../../packages/contracts/public-v1.openapi.mjs'
import { isPublicContentV1 } from '../../../packages/contracts/public-content-v1.ts'
import { isPublicRecordV1 } from '../../../packages/contracts/public-declarative-v1.ts'
import { isDraftDiagnostics } from '../src/editorial/draftDiagnosticsContract.ts'
import { parseListingQuery, parsePublicQuery, parseRecordQuery, parseRecordsQuery, parseSettingsQuery, parseTermQuery } from '../src/public/query.ts'

const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })
const published = name => ({ schema: ajv.compile({ ...openapi, $ref: `#/components/schemas/${name}` }), runtime: undefined })
const validators = {
  PublicContentV1: { ...published('PublicContentV1'), runtime: isPublicContentV1 },
  PublicRecordV1: { ...published('PublicRecordV1'), runtime: isPublicRecordV1 },
  // Private panel response: it has no OpenAPI schema on purpose.
  DraftDiagnostics: { runtime: isDraftDiagnostics },
}
const read = async path => (await readFile(new URL(`../../../${path}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n').replace(/^﻿/, '')
const documents = ['docs/content-model/TER-13-PUBLIC-V1.md', 'docs/content-model/TER-13-OPENAPI.md', 'docs/content-model/PAGE_BLOCKS_V1.md',
  'docs/content-model/DRAFT_DIAGNOSTICS.md', 'docs/content-model/ROYER_CONTRACT_INVENTORY.md',
  'packages/contracts/public-catalog-v1.md', 'packages/contracts/public-declarative-v1.md']

test('every JSON example in the contract documents declares its contract and satisfies it', async () => {
  const seen = []
  for (const path of documents) {
    const text = await read(path)
    const examples = [...text.matchAll(/<!-- contract-example: (\w+) -->\n```json\n([\s\S]*?)\n```/g)]
    assert.equal(examples.length, [...text.matchAll(/^```json$/gm)].length, `${path}: mark each JSON block with its contract`)
    for (const [, name, body] of examples) {
      const validator = validators[name]
      assert.ok(validator, `${path}: unknown contract ${name}`)
      const value = JSON.parse(body)
      assert.equal(validator.runtime(value), true, `${path}: ${name} runtime validator`)
      if (validator.schema) assert.equal(validator.schema(value), true, `${path}: ${ajv.errorsText(validator.schema.errors)}`)
      seen.push(name)
    }
  }
  assert.deepEqual(seen.sort(), ['DraftDiagnostics', 'PublicContentV1', 'PublicRecordV1'])
})

test('documented request examples are accepted by the server query parsers', async () => {
  const parsers = { content: parsePublicQuery, listing: parseListingQuery, settings: parseSettingsQuery, term: parseTermQuery, records: parseRecordsQuery, record: parseRecordQuery }
  let checked = 0
  for (const path of documents) {
    for (const [, route, query] of (await read(path)).matchAll(/`GET (\/public\/v1\/(\w+)\?[^`\s<>]+)`/g).map(match => [match[0], match[2], match[1]])) {
      assert.ok(parsers[route], `${path}: ${query}`)
      const url = `https://cms.example${query}`
      assert.doesNotThrow(() => parsers[route](url, new URL(url).searchParams.get('siteId')), `${path}: ${query}`)
      checked++
    }
  }
  assert.ok(checked >= 5, `${checked} request examples`)
})

test('the current version and every public path are documented for the consumer', async () => {
  for (const path of ['docs/content-model/TER-13-OPENAPI.md', 'docs/content-model/ROYER_CONTRACT_INVENTORY.md']) {
    const text = await read(path)
    assert.ok(text.includes(`\`${openapi.info.version}\``), `${path}: version ${openapi.info.version}`)
    for (const route of Object.keys(openapi.paths)) assert.ok(text.includes(route), `${path}: ${route}`)
  }
  for (const path of ['docs/content-model/TER-13-PUBLIC-V1.md', 'packages/contracts/public-declarative-v1.md']) {
    assert.ok((await read(path)).includes(openapi.info.version), `${path}: version ${openapi.info.version}`)
  }
})
