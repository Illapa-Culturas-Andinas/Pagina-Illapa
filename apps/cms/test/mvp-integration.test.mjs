import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

// MVP integration · TER-45 × TER-46/47. The application and PostgreSQL decide
// global template authority with the same action → capability mapping. The
// modules import Payload, so the test compares their declarations as source.

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8')

function pairs(text) {
  return Object.fromEntries([...text.matchAll(/(\w+):\s*'([\w.]+)'/g)].map(match => [match[1], match[2]]))
}

function applicationMapping() {
  const authority = source('../src/editorial/templateAuthority.ts')
  const capability = pairs(authority.match(/templateCapability[^=]*=\s*\{([^}]*)\}/s)[1])
  const commands = pairs(source('../src/editorial/composition/templates.ts').match(/const authority[^=]*=\s*\{([^}]*)\}/s)[1])
  return Object.fromEntries(Object.entries(commands).map(([action, kind]) => [action, capability[kind]]))
}

function databaseMapping() {
  const migration = source('../src/migrations/20261206_010000_mvp_template_capabilities.ts')
  const body = migration.match(/illapa_template_capability_for[\s\S]*?\$fn\$([\s\S]*?)\$fn\$/)[1]
  const mapping = {}
  for (const [, list, capability] of body.matchAll(/p_action IN \(([^)]*)\) THEN '([\w.]+)'/g)) {
    for (const [, action] of list.matchAll(/'(\w+)'/g)) mapping[action] = capability
  }
  return mapping
}

test('every template command maps to the same global capability in the application and PostgreSQL', () => {
  const app = applicationMapping(), db = databaseMapping()
  assert.deepEqual(Object.keys(app).sort(), Object.keys(db).sort())
  assert.deepEqual(app, db)
})

test('review and publication decisions need templates.publish; authoring needs templates.manage', () => {
  const app = applicationMapping()
  for (const action of ['approve', 'reject', 'return', 'publish']) assert.equal(app[action], 'templates.publish', action)
  for (const action of ['create', 'edit', 'restore', 'derive', 'promote', 'submit']) assert.equal(app[action], 'templates.manage', action)
})

test('template capabilities are global in the catalog', () => {
  const catalog = source('../src/access/capabilities.ts')
  for (const capability of ['templates.manage', 'templates.publish']) {
    assert.match(catalog, new RegExp(`'${capability.replace('.', '\\.')}':\\s*\\{\\s*scope:\\s*'global'`))
  }
})

test('the sidebar links the registered templates view', () => {
  const links = source('../src/admin/ModuleLinks.tsx')
  const config = source('../src/payload.config.ts')
  assert.match(links, /href: '\/admin\/plantillas'/)
  assert.match(config, /plantillas: \{[^}]*path: '\/plantillas'/)
})
