import assert from 'node:assert/strict'
import { test } from 'node:test'
import sharp from 'sharp'
import { maxBytes, validatedVariants } from '../src/media/storage.ts'

test('bounded private variants are decoded, resized and stripped of metadata', async () => {
  const bytes = await sharp({create:{width:1800,height:900,channels:3,background:'blue'}}).withMetadata().jpeg().toBuffer()
  const variants = await validatedVariants(bytes,'image/jpeg')
  for (const [name,width] of [['original',1800],['card',640],['hero',1440]]) {
    const meta = await sharp(variants[name]).metadata()
    assert.equal(meta.format,'webp'); assert.equal(meta.width,width); assert.equal(meta.exif,undefined)
  }
  for (const [data,mime] of [[bytes,'image/webp'],[bytes.slice(0,9),'image/jpeg'],[Buffer.alloc(maxBytes+1),'image/png'],[Buffer.from('bad'),'application/pdf']]) {
    await assert.rejects(validatedVariants(data,mime))
  }
})


test('admitted raster formats decode to WebP and PDF documents keep their bytes', async () => {
  const raster = sharp({create:{width:12,height:8,channels:3,background:'white'}})
  for (const [mime,data] of [
    ['image/png', await raster.clone().png().toBuffer()],
    ['image/webp', await raster.clone().webp().toBuffer()],
    ['image/avif', await raster.clone().avif().toBuffer()],
  ]) {
    const variants = await validatedVariants(data,mime)
    assert.deepEqual(Object.keys(variants).sort(), ['card','hero','original'])
    assert.equal((await sharp(variants.card).metadata()).format,'webp')
  }
  const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n')
  assert.deepEqual(await validatedVariants(pdf,'application/pdf'), {document:pdf})
  await assert.rejects(validatedVariants(pdf.subarray(0,-8),'application/pdf'))
  for (const action of ['/OpenAction', '/JavaScript', '/#4aS', '/EmbeddedFile', '/Launch']) {
    await assert.rejects(validatedVariants(Buffer.from('%PDF-1.7\n' + action + '\n%%EOF\n'),'application/pdf'))
  }
})
