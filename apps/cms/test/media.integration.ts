import assert from 'node:assert/strict'
import { createLocalReq, type Payload, type TypedUser } from 'payload'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { reconcileMedia } from '../src/media/reconcile'
import { mkdir, readdir, writeFile, readFile, unlink, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { transitionMedia, uploadMedia } from '../src/media/commands'
import { publishedMediaURLs } from '../src/media/projection'
import { maxBytes } from '../src/media/storage'

export async function verifyMedia(payload: Payload, users: TypedUser[], tokens: string[], base: string, fixtureOwner: typeof payload.db.pool) {
  const image = await sharp({ create: { width: 70,height: 40,channels: 3,background: 'green' } }).png().toBuffer()
  const form = () => {
    const data = new FormData()
    for (const [k,v] of Object.entries({siteId:'ter10-en',title:'Media integration',alt:'Green rectangle',rightsHolder:'Fixture',license:'Test only',rightsEvidence:'Generated fixture'})) data.set(k,v)
    data.set('title_es','Medio de integración'); data.set('alt_es','Rectángulo verde')
    data.set('file',new Blob([new Uint8Array(image)],{type:'image/png'}),'fixture.png')
    return data
  }
  const headers = (at: number) => ({authorization:'JWT ' + tokens[at]})
  const upload = (at: number, data = form()) => fetch(base + '/api/editorial/media/upload',{method:'POST',headers:headers(at),body:data})
  assert.equal((await upload(3)).status,403)
  const wrong = form(); wrong.set('file',new Blob([new Uint8Array(image)],{type:'application/pdf'}),'wrong.pdf')
  assert.equal((await upload(0,wrong)).status,400)
  const directory = process.env.ILLAPA_MEDIA_DIR
  assert.ok(directory && new URL(process.env.DATABASE_URL!).pathname === '/illapa_ter10_test', 'Dedicated media fixture required')
  await mkdir(directory, { recursive: true })
  const filesBefore = await readdir(directory)
  assert.equal(filesBefore.length, 0, 'Use an empty private directory reserved for this disposable suite')
  const duplicateLocale = form()
  duplicateLocale.set('title_en', 'Duplicate')
  duplicateLocale.set('alt_en', 'Duplicate')
  for (let attempt=0; attempt<3; attempt++) assert.equal((await upload(0, duplicateLocale)).status, 400)
  const oversized = form()
  oversized.set('file',new Blob([new Uint8Array(maxBytes+1)],{type:'image/png'}),'oversized.png')
  assert.equal((await upload(0,oversized)).status,413)
  const malformed = await fetch(base+'/api/editorial/media/upload',{
    method:'POST',headers:{...headers(0),'content-type':'multipart/form-data; boundary=broken'},body:'not multipart',
  })
  assert.equal(malformed.status,400)
  assert.deepEqual(await readdir(directory), filesBefore)
  assert.equal((await payload.db.pool.query('SELECT id FROM media')).rowCount, 0)
  const blockedRoot = join(directory, 'blocked-root')
  await writeFile(blockedRoot, 'not a directory')
  const previousRoot = process.env.ILLAPA_MEDIA_DIR
  try {
    process.env.ILLAPA_MEDIA_DIR = blockedRoot
    await assert.rejects(uploadMedia(await createLocalReq({user:users[0]},payload),form()), /Almacenamiento temporalmente no disponible/)
    assert.equal((await payload.db.pool.query('SELECT id FROM media')).rowCount, 0)
    assert.deepEqual(await readdir(directory), ['blocked-root'])
  } finally {
    process.env.ILLAPA_MEDIA_DIR = previousRoot
    await unlink(blockedRoot)
  }
  await payload.db.pool.query('UPDATE media_upload_windows SET attempts=20,opened_at=now() WHERE actor_id=$1',[users[0].id])
  assert.equal((await upload(0)).status,429)
  assert.deepEqual(await readdir(directory), filesBefore)
  await payload.db.pool.query("UPDATE media_upload_windows SET opened_at=now()-interval '2 minutes' WHERE actor_id=$1",[users[0].id])
  assert.equal((await upload(0,wrong)).status,400)
  assert.equal((await payload.db.pool.query('SELECT attempts FROM media_upload_windows WHERE actor_id=$1',[users[0].id])).rows[0].attempts,1)
  await fixtureOwner.query("ALTER TABLE media ADD CONSTRAINT fixture_reject CHECK (license <> 'Injected failure')")
  const rejected = form()
  rejected.set('license', 'Injected failure')
  try {
    assert.equal((await upload(0, rejected)).status, 500)
    assert.equal((await payload.db.pool.query('SELECT id FROM media')).rowCount, 0)
    assert.deepEqual(await readdir(directory), filesBefore)
  } finally { await fixtureOwner.query('ALTER TABLE media DROP CONSTRAINT fixture_reject') }
  // Keep revocation uncommitted until this upload reaches its authoritative check.
  const guard = await fixtureOwner.connect()
  try {
    await guard.query('BEGIN')
    await guard.query('SELECT id FROM illapa_authority_guard WHERE id=1 FOR UPDATE')
    await guard.query("UPDATE users SET lock_until=now()+interval '1 hour' WHERE id=$1", [users[0].id])
    const request = upload(0)
    let waiting = false
    for (let attempt=0; attempt<200 && !waiting; attempt++) {
      const blocked = await guard.query('SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))')
      waiting = !!blocked.rowCount
      if (!waiting) await delay(25)
    }
    await guard.query('COMMIT')
    assert.equal((await request).status,403)
    assert.ok(waiting, 'upload reached the locked authorization guard')
    assert.deepEqual(await readdir(directory), filesBefore)
  } finally {
    await guard.query('ROLLBACK')
    guard.release()
    await fixtureOwner.query('UPDATE users SET lock_until=NULL WHERE id=$1',[users[0].id])
  }
  const concurrent = await Promise.all([upload(0), upload(0)])
  for (const response of concurrent) assert.equal(response.status,201,await response.clone().text())
  const concurrentIDs = await Promise.all(concurrent.map(response => response.json()))
  assert.notEqual(concurrentIDs[0].id,concurrentIDs[1].id)
  const shared = await payload.db.pool.query('SELECT manifest FROM media WHERE id=ANY($1::int[])',
    [concurrentIDs.map(row => row.id)])
  assert.equal(shared.rowCount,2)
  assert.deepEqual(shared.rows[0].manifest,shared.rows[1].manifest)
  assert.equal((await readdir(directory)).length,new Set(Object.values(shared.rows[0].manifest)).size,
    'concurrent uploads retain one private blob per distinct hash')
  const saved = await upload(0)
  assert.equal(saved.status,201,await saved.clone().text())
  const parent = await saved.json()
  const parentCommand = async (at: number, action: string) =>
    transitionMedia(await createLocalReq({user:users[at]},payload), parent.id, parent.revision, action)
  await parentCommand(0,'submit')
  await parentCommand(1,'return')
  for (const method of ['GET', 'HEAD']) assert.equal((await fetch(base + '/assets/' + parent.revision + '/card?preview=1',
    { method, headers: headers(0) })).status, 404, 'returned revision preview must be denied')
  await assert.rejects(parentCommand(0,'submit'))
  const correction = form()
  correction.set('previousRevision', parent.revision)
  correction.set('sourceUrl', 'https://example.test/license')
  correction.set('alt', 'Corrected description')
  correction.delete('file')
  const corrected = await upload(0, correction)
  assert.equal(corrected.status, 201)
  const {id,revision} = await corrected.json()
  assert.notEqual(id, parent.id)
  assert.notEqual(revision, parent.revision)
  for (const method of ['GET', 'HEAD']) assert.equal((await fetch(base + '/assets/' + parent.revision + '/card?preview=1',
    { method, headers: headers(0) })).status, 404, 'superseded revision preview must be denied')
  assert.equal((await upload(0, correction)).status, 409)
  assert.equal((await payload.db.pool.query('SELECT previous_revision FROM media WHERE id=$1',[id])).rows[0].previous_revision,parent.revision)
  const revisions = await payload.db.pool.query('SELECT id,manifest FROM media WHERE id=ANY($1::int[]) ORDER BY id',[[parent.id,id]])
  assert.deepEqual(revisions.rows[0].manifest,revisions.rows[1].manifest,'metadata correction retains immutable blob hashes')
  const correctionEvents = await payload.db.pool.query("SELECT media_id,action FROM media_events WHERE media_id=ANY($1::int[]) AND action IN ('supersede','correct') ORDER BY id",[[parent.id,id]])
  assert.deepEqual(correctionEvents.rows,[{media_id:parent.id,action:'supersede'},{media_id:id,action:'correct'}])
  const pending = await (await upload(0)).json()
  const translated = await payload.findByID({collection:'media',id,user:users[0],overrideAccess:false,locale:'es',depth:0})
  assert.equal(translated.alt,'Rectángulo verde')
  const path = base + '/assets/' + revision + '/card'
  const get = (at: number,method='GET',url=path) => fetch(url,{method,headers:headers(at)})
  const change = async (at: number, action: string, version=revision) => transitionMedia(await createLocalReq({user:users[at]},payload),id,version,action)
  assert.equal((await get(0)).status,404)
  assert.equal((await get(3,'GET',path+'?preview=1')).status,404)
  assert.equal((await get(1,'GET',path+'?preview=1')).status,200)
  await assert.rejects(change(2,'publish'))
  await assert.rejects(change(0,'submit','stale'))
  await assert.rejects(change(3,'submit'))
  await change(0,'submit')
  await assert.rejects(change(0,'approve'), /autor no puede revisar/)
  await change(1,'approve')
  await change(2,'publish')
  await assert.rejects(change(2,'publish'))
  assert.equal((await fetch(path)).status,404)
  assert.equal((await get(3,'HEAD')).status,404)
  const head = await get(0,'HEAD'), body = await get(0)
  assert.equal(head.status,200)
  assert.equal(head.headers.get('content-length'),body.headers.get('content-length'))
  assert.equal(await head.text(),'')
  assert.equal(body.headers.get('content-type'),'image/webp')
  assert.equal((await sharp(Buffer.from(await body.arrayBuffer())).metadata()).format,'webp')
  assert.equal((await get(0,'POST')).status,405)
  assert.equal(await publishedMediaURLs(payload,users[3],'ter10-en',id),null)
  assert.deepEqual(await publishedMediaURLs(payload,users[0],'ter10-en',id),{original:'/assets/'+revision+'/original',card:'/assets/'+revision+'/card',hero:'/assets/'+revision+'/hero'})
  const original = await get(0,'GET',base + '/assets/' + revision + '/original')
  assert.equal(original.status,200)
  assert.equal((await sharp(Buffer.from(await original.arrayBuffer())).metadata()).format,'webp')
  await assert.rejects(payload.findByID({collection:'media',id,user:users[3],overrideAccess:true}))
  await assert.rejects(payload.update({collection:'media',id,user:users[0],overrideAccess:true,data:{title:'Replacement'}}))
  const optimized = await get(0,'GET',base + '/_next/image?url=' + encodeURIComponent('/assets/' + revision + '/card') + '&w=640&q=75')
  assert.equal(optimized.status,404)
  assert.equal((await get(0,'GET',base + '/media/fixture.png')).status,404)
  assert.equal((await get(0,'GET',base + '/api/media/file/fixture.png')).status,404)
  const manifest = (await payload.db.pool.query('SELECT manifest FROM media WHERE id=$1',[id])).rows[0].manifest
  const blob = join(directory, manifest.card)
  const intact = await readFile(blob)
  const old = new Date(Date.now() - 48*60*60*1000)
  const orphan = join(directory, createHash('sha256').update(randomUUID()).digest('hex'))
  await writeFile(orphan, 'uncommitted fixture')
  await utimes(blob, old, old)
  await reconcileMedia(payload, true)
  assert.ok(await readFile(orphan))
  await utimes(orphan, old, old)
  assert.ok(await reconcileMedia(payload, false))
  assert.ok(await readFile(orphan))
  assert.ok(await reconcileMedia(payload, true))
  await assert.rejects(readFile(orphan), {code:'ENOENT'})
  assert.deepEqual(await readFile(blob), intact, 'parent and child share a referenced hash')
  try {
    await unlink(blob)
    assert.equal((await get(0)).status, 503)
    await writeFile(blob, 'corrupt')
    const failure = await get(0)
    assert.equal(failure.status, 503)
    assert.equal(await failure.text(), '')
  } finally { await writeFile(blob, intact) }
  console.log('TER-11: upload, rendition, exact revision, site roles, independent review, scoped projection and private GET/HEAD verified')
  const withdraw = async () => {
    const command = async (at: number, reason: string) =>
      transitionMedia(await createLocalReq({user:users[at]},payload), id, revision, 'withdraw', reason)
    await assert.rejects(command(1,'License expired'))
    await assert.rejects(command(2,' '))
    const [racingRead, ...results] = await Promise.all([get(0), Promise.allSettled([command(2,'License expired'), command(2,'License expired')])])
    assert.ok([200,404].includes(racingRead.status))
    assert.equal(results[0].filter(result => result.status === 'fulfilled').length, 1)
    for (const suffix of ['', '?preview=1']) for (const method of ['GET','HEAD']) assert.equal((await get(0,method,path+suffix)).status,404)
    assert.equal(await publishedMediaURLs(payload,users[0],'ter10-en',id),null)
    const audit = await payload.db.pool.query('SELECT m.state,w.actor_id,w.reason FROM media_withdrawals w JOIN media m ON w.media_id=m.id WHERE m.id=$1',[id])
    assert.deepEqual(audit.rows,[{state:'published',actor_id:users[2].id,reason:'License expired'}])
    const event = await payload.db.pool.query("SELECT action,actor_id FROM media_events WHERE media_id=$1 AND action='withdraw'",[id])
    assert.deepEqual(event.rows,[{action:'withdraw',actor_id:users[2].id}])
    await assert.rejects(payload.db.pool.query('DELETE FROM media_withdrawals WHERE media_id=$1',[id]))
    const history = await (await get(0,'GET',base+'/api/editorial/workspace?siteId=ter10-en&mode=withdrawals')).json()
    assert.ok(history.withdrawals.some((row: {media_id:number;reason:string}) => row.media_id === id && row.reason === 'License expired'))
    const historicalMetadata = await payload.findByID({collection:'media',id,user:users[0],overrideAccess:false,depth:0})
    assert.equal(historicalMetadata.revision,revision)
    const choices = await (await get(0,'GET',base+'/api/editorial/workspace?siteId=ter10-en&mode=choices')).json()
    assert.ok(!choices.choices.media.some((row: {id:number}) => row.id === id))
  }
  // Preserve one independently approved, non-withdrawn revision in the
  // disposable fixture so CI can serve an existing blob after DB+volume restore.
  const recoveryResponse = await upload(0)
  assert.equal(recoveryResponse.status, 201, await recoveryResponse.clone().text())
  const recoveryRevision = await recoveryResponse.json() as { id: number; revision: string }
  const recoveryCommand = async (at: number, action: string) =>
    transitionMedia(await createLocalReq({ user: users[at] }, payload), recoveryRevision.id, recoveryRevision.revision, action)
  await recoveryCommand(0, 'submit')
  await recoveryCommand(1, 'approve')
  await recoveryCommand(2, 'publish')
  assert.ok(await publishedMediaURLs(payload, users[0], 'ter10-en', recoveryRevision.id))
  return { asset: id as number, pending: pending.id as number, withdraw }
}
