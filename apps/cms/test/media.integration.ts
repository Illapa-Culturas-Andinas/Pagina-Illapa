import assert from 'node:assert/strict'
import { createLocalReq, type Payload, type TypedUser } from 'payload'
import sharp from 'sharp'
import { transitionMedia } from '../src/media/commands'
import { publishedMediaURLs } from '../src/media/projection'

export async function verifyMedia(payload: Payload, users: TypedUser[], tokens: string[], base: string) {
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
  const saved = await upload(0)
  assert.equal(saved.status,201,await saved.clone().text())
  const {id,revision} = await saved.json()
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
  console.log('TER-11: upload, rendition, exact revision, site roles, independent review, scoped projection and private GET/HEAD verified')
  return id as number
}
