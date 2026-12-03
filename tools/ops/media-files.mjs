import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat } from 'node:fs/promises'

/** The CMS stores each private blob flat, named by the SHA-256 of its bytes. */
export const blobName = /^[a-f0-9]{64}$/

export async function sha256File(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

/** A plain file only: symbolic links and special entries are refused before reading. */
export async function regularFile(file) {
  const info = await lstat(file)
  if (!info.isFile()) throw new Error(`Not a regular file: ${file}`)
  return info
}

export const referencedBlobsSQL = `SELECT COALESCE(json_agg(DISTINCT value),'[]'::json) FROM media CROSS JOIN LATERAL jsonb_each_text(manifest)`
export const tableNamesSQL = `SELECT COALESCE(json_agg(table_name ORDER BY table_name),'[]'::json) FROM information_schema.tables
  WHERE table_schema='public' AND table_type='BASE TABLE'`
