import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, dirname } from 'node:path'
import test from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const file = (path) => join(root, path)

test('each Illapa market has a distinct site ID and locale', () => {
  for (const [locale, language] of Object.entries({ en: 'english', es: 'spanish', pt: 'portuguese' })) {
    const path = file('src/sites/' + language + '/site.ts')
    assert.ok(existsSync(path), 'missing market config: ' + locale)
    const source = readFileSync(path, 'utf8')
    assert.ok(source.includes("id: 'illapa-" + locale + "'"))
    assert.ok(source.includes("locale: '" + locale + "'"))
  }
})

test('shared templates cover repeated business page types', () => {
  for (const kind of ['home', 'article', 'tour', 'destination', 'category']) {
    assert.ok(existsSync(file('src/templates/' + kind)), 'missing template: ' + kind)
  }
  const home = readFileSync(file('src/features/home/home-page.tsx'), 'utf8')
  assert.match(home, /HomeTemplate/)
  assert.match(home, /getMarketSite/)
})

test('web source does not import other app source directories', () => {
  function scan(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) scan(path)
      else if (/\.[cm]?[jt]sx?$/.test(entry.name)) {
        const content = readFileSync(path, 'utf8')
        assert.doesNotMatch(content, /from\s*['"][^'"]*apps\/(cms|api)\//)
      }
    }
  }
  scan(file('src'))
})

test('QA dynamic route is scoped under /qa/[market] with no root catch-all and no dangerouslySetInnerHTML', () => {
  assert.ok(existsSync(file('src/app/qa/[market]/[[...path]]/page.tsx')))

  const appEntries = readdirSync(file('src/app'), { withFileTypes: true })
  for (const entry of appEntries) {
    assert.ok(!entry.name.startsWith('[...'), `unexpected root catch-all: ${entry.name}`)
    assert.ok(!entry.name.startsWith('[[...'), `unexpected root optional catch-all: ${entry.name}`)
  }

  for (const marketDir of ['src/app/(english)', 'src/app/es', 'src/app/pt']) {
    for (const entry of readdirSync(file(marketDir), { withFileTypes: true })) {
      assert.ok(!entry.name.startsWith('[...') && !entry.name.startsWith('[[...'),
        `unexpected catch-all under ${marketDir}: ${entry.name}`)
    }
  }

  const qaPageRoute = readFileSync(file('src/app/qa/[market]/[[...path]]/page.tsx'), 'utf8')
  assert.match(qaPageRoute, /ILLAPA_QA_PAGES\s*!==\s*'true'/)
  assert.match(qaPageRoute, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/)

  function scanNoDangerousHtml(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const fullPath = join(directory, entry.name)
      if (entry.isDirectory()) scanNoDangerousHtml(fullPath)
      else if (/\.[cm]?[jt]sx?$/.test(entry.name)) {
        const content = readFileSync(fullPath, 'utf8')
        assert.doesNotMatch(content, /dangerouslySetInnerHTML/)
      }
    }
  }
  scanNoDangerousHtml(file('src/features/qa-page'))
  scanNoDangerousHtml(file('src/app/qa'))
})
