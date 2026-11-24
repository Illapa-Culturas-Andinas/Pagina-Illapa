import assert from 'node:assert/strict'
import test from 'node:test'
import { projectPath } from '../src/routing/projection.ts'

test('projection requires a resolved route and explicit site and collection policy', () => {
  const route = { siteId: 'illapa-en', contentType: 'pages', pathname: '/guide', approvedVersion: '2', contentId: '1', state: 'published', breadcrumbs: [] }
  const policy = [{ siteId: 'illapa-en', contentType: 'pages' }]
  assert.equal(projectPath(route), null)
  assert.equal(projectPath(null, policy), null)
  assert.equal(projectPath({ ...route, siteId: 'another' }, policy), null)
  assert.equal(projectPath({ ...route, contentType: 'travel-resources' }, policy), null)
  assert.deepEqual(projectPath(route, policy), { pathname: '/guide' })
})
