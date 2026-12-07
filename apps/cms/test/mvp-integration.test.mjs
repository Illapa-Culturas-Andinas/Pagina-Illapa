import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

// MVP integration · TER-45 × TER-46/47. The application and PostgreSQL decide
// global template authority with the same action → capability mapping and the
// same list of template capabilities (R2-4: manage, review and publish are
// separate). The modules import Payload, so the test compares their
// declarations as source; the SQL side is read from the migration history in
// the order Payload applies it (index.ts), so later migrations are taken into
// account without editing this test.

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

/** Up() bodies of the registered migrations, in the order Payload applies them. */
function migrationsInOrder() {
  const index = source('../src/migrations/index.ts')
  return [...index.matchAll(/name: '(\w+)'/g)].map(match => {
    const text = source(`../src/migrations/${match[1]}.ts`)
    const down = text.indexOf('export async function down')
    return { name: match[1], up: down < 0 ? text : text.slice(0, down) }
  })
}

/** Body of the LAST definition of an SQL function across the migration history. */
function latestDefinition(name) {
  const pattern = new RegExp(`FUNCTION ${name}\\([^)]*\\)[^$]*\\$fn\\$([\\s\\S]*?)\\$fn\\$`, 'g')
  const bodies = migrationsInOrder().flatMap(({ name: migration, up }) => [...up.matchAll(pattern)].map(match => ({ migration, body: match[1] })))
  assert.ok(bodies.length, `${name} is defined`)
  return bodies.at(-1)
}

function databaseMapping() {
  const { body } = latestDefinition('illapa_template_capability_for')
  const mapping = {}
  for (const [, list, capability] of body.matchAll(/p_action IN \(([^)]*)\) THEN '([\w.]+)'/g)) {
    for (const [, action] of list.matchAll(/'(\w+)'/g)) mapping[action] = capability
  }
  return mapping
}

/** The one list of template capabilities (editorial/templateAuthority.ts). */
const templateList = () => [...source('../src/editorial/templateAuthority.ts').match(/templateCapabilities = \[([^\]]*)\]/)[1].matchAll(/'([\w.]+)'/g)].map(match => match[1])
const sorted = values => [...values].sort()

test('every template command maps to the same global capability in the application and PostgreSQL', () => {
  const app = applicationMapping(), db = databaseMapping()
  assert.deepEqual(Object.keys(app).sort(), Object.keys(db).sort())
  assert.deepEqual(app, db)
})

test('R2-4: review, publication and authoring are separate capabilities', () => {
  const app = applicationMapping()
  for (const action of ['approve', 'reject', 'return']) assert.equal(app[action], 'templates.review', action)
  assert.equal(app.publish, 'templates.publish')
  for (const action of ['create', 'edit', 'restore', 'derive', 'promote', 'submit']) assert.equal(app[action], 'templates.manage', action)
})

test('R2-4: the same template capabilities in the catalog, SQL, the command, the endpoints and the navigation', () => {
  const list = templateList()
  assert.deepEqual(sorted(list), ['templates.manage', 'templates.publish', 'templates.review'])
  // Application catalog (the roles UI renders its checkboxes from it): global only.
  const catalog = source('../src/access/capabilities.ts')
  assert.deepEqual(sorted([...catalog.matchAll(/'(templates\.\w+)':\s*\{\s*scope:\s*'global'/g)].map(match => match[1])), sorted(list))
  assert.equal([...catalog.matchAll(/'templates\.\w+':/g)].length, list.length, 'no site-scoped template capability')
  // SQL catalog: the initial snapshot plus forward migrations that insert into it.
  const sqlCatalog = new Set()
  for (const { up } of migrationsInOrder()) {
    if (!/authorization_capability_catalog/.test(up)) continue
    for (const match of up.matchAll(/'(templates\.\w+)'/g)) sqlCatalog.add(match[1])
  }
  for (const capability of list) assert.ok(sqlCatalog.has(capability), `${capability} is in the SQL catalog`)
  // Evidence guard: template authority means any of them.
  assert.deepEqual(sorted([...latestDefinition('illapa_is_template_authority').body.matchAll(/'(templates\.\w+)'/g)].map(match => match[1])), sorted(list))
  // Command, SQL mapping and the revocation of the approver use the same names.
  assert.deepEqual(sorted(new Set(Object.values(applicationMapping()))), sorted(list))
  assert.deepEqual(sorted(new Set(Object.values(databaseMapping()))), sorted(list))
  assert.match(latestDefinition('illapa_template_capability_guard').body, /approver_id, 'templates\.review'/)
  assert.match(source('../src/editorial/composition/templates.ts'), /illapa_has_global_capability\(\$\{approver\}, 'templates\.review'\)/)
  // Readers (endpoints, navigation, native collection) use the shared list, never a subset of their own.
  // TER-43: the navigation authority is computed in admin/navigation/authority.ts from the shared list.
  for (const file of ['../src/editorial/composition/endpoints.ts', '../src/admin/navigation/authority.ts', '../src/collections/templates/index.ts']) {
    const text = source(file)
    assert.match(text, /templateCapabilities/, `${file} reads the shared list`)
    assert.doesNotMatch(text, /'templates\.(manage|review|publish)'/, `${file} names no template capability on its own`)
  }
  // The navigation tree reads only that server-computed authority.
  assert.doesNotMatch(source('../src/admin/navigation/tree.ts'), /'templates\.(manage|review|publish)'/, 'the navigation tree names no template capability')
})

test('the sidebar links the registered templates view', () => {
  // TER-43: the sidebar derives from the typed navigation tree.
  const links = source('../src/admin/navigation/tree.ts')
  const config = source('../src/payload.config.ts')
  assert.match(links, /view\('\/admin\/plantillas', null, \{ key: 'plantillas\.todas'/)
  assert.match(config, /plantillas: \{[^}]*path: '\/plantillas'/)
})
