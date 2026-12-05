import assert from 'node:assert/strict'
import { test } from 'node:test'
import { capabilities, capabilityCatalog, validCapabilities } from '../src/access/capabilities.ts'

test('TER-45 catalog denies unknown, duplicated and cross-scope capabilities', () => {
  assert.equal(validCapabilities([], 'site'), true)
  assert.equal(validCapabilities(['pages.read', 'pages.publish.direct'], 'site'), true)
  assert.equal(validCapabilities(['templates.publish', 'roles.manage'], 'global'), true)
  for (const value of [['templates.manage'], ['templates.publish'], ['pages.nope'], ['pages.read', 'pages.read'], ['__proto__'], [null], { 'pages.read': true }]) {
    assert.equal(validCapabilities(value, 'site'), false)
  }
  assert.equal(validCapabilities(['pages.read'], 'global'), false)
  assert.equal(validCapabilities([], ''), false)
  for (const name of capabilities) {
    const { group, label } = capabilityCatalog[name]
    assert.ok(group && label)
  }
})
