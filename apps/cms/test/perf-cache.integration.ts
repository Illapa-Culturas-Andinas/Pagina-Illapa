import assert from 'node:assert/strict'
import { snapshotVersions, snapshotMedia, type NativeVersion } from '../src/public/read-cache'
import type { PublicContext } from '../src/public/snapshot'

let versionCalls = 0, mediaCalls = 0
const ids = Array.from({ length: 600 }, (_, index) => String(index + 1))
const versions: NativeVersion[] = ids.map(id => ({ id, parent: id, version: { title: id } }))
const context = () => ({
  payload: { findVersions: async ({ where }: { where: { id: { in: string[] } } }) => {
    versionCalls++
    return { docs: versions.filter(row => where.id.in.includes(String(row.id))) }
  } },
  checkBudget: async () => {},
  db: { execute: async () => {
    mediaCalls++
    return { rows: ids.map(id => ({ id: Number(id), kind: 'image', title: id, alt: id })) }
  } },
}) as unknown as PublicContext

const first = context()
assert.equal((await snapshotVersions(first, 'pages', ids)).docs.length, 600, 'eviction must not truncate this result')
assert.equal(first.readCache!.versions.size, 512)
assert.equal(versionCalls, 1)
assert.equal((await snapshotVersions(first, 'pages', ['600'])).docs.length, 1)
assert.equal(versionCalls, 1, 'same request reuses a version')
await snapshotVersions(first, 'pages', ['1'])
assert.equal(versionCalls, 2, 'evicted version is read again')
await snapshotVersions(first, 'pages', ['missing'])
await snapshotVersions(first, 'pages', ['missing'])
assert.equal(versionCalls, 3, 'a miss is shared only inside this request')
await snapshotVersions(first, 'tours', ['600'])
assert.equal(versionCalls, 4, 'collection is part of the key')
await snapshotVersions(context(), 'pages', ['600'])
assert.equal(versionCalls, 5, 'no cache across requests or retry contexts')
assert.equal((await snapshotMedia(first, 1, ids)).size, 600, 'media eviction must not truncate this result')
assert.equal(first.readCache!.media.size, 512)
await snapshotMedia(first, 1, ['600'])
assert.equal(mediaCalls, 1)
await snapshotMedia(first, 2, ['600'])
assert.equal(mediaCalls, 2, 'site is part of the media key')
await snapshotMedia(context(), 1, ['600'])
assert.equal(mediaCalls, 3, 'media do not survive this snapshot')
console.log('snapshot IO cache: reuse, misses, collection/site isolation and bounded eviction passed')
