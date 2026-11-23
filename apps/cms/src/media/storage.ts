import { createHash } from 'node:crypto'
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { APIError } from 'payload'

export const maxBytes = 12 * 1024 * 1024
export type Variant = 'original' | 'card' | 'hero' | 'document'
export type Manifest = Partial<Record<Variant, string>>
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const invalid = () => new APIError('Archivo no admitido o dañado', 400)

function blobPath(hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw invalid()
  const root = path.normalize(process.env.ILLAPA_MEDIA_DIR || path.join(homedir(), '.illapa', 'media'))
  if (!path.isAbsolute(root)) throw new Error('ILLAPA_MEDIA_DIR must be an absolute private path')
  if (root.split(path.sep).some(part => part.toLowerCase() === 'public')) throw new Error('Private storage required')
  return path.join(root, hash)
}

async function store(data: Buffer) {
  const hash = digest(data)
  const dest = blobPath(hash)
  await mkdir(path.dirname(dest), { recursive: true, mode: 0o700 })
  // Unique temporary file followed by an atomic hard link keeps partial bytes invisible.
  const temp = dest + '.' + crypto.randomUUID()
  await writeFile(temp, data, { flag: 'wx', mode: 0o600 })
  try {
    await link(temp, dest)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || digest(await readFile(dest)) !== hash) throw error
  } finally { await unlink(temp) }
  return hash
}

export async function validatedVariants(bytes: Buffer, mime: string): Promise<Record<string, Buffer>> {
  if (!bytes.length || bytes.length > maxBytes) throw new APIError('Tamaño no permitido', 413)
  if (mime === 'application/pdf') {
    if (!/^%PDF-(1\.[0-7]|2\.0)/.test(bytes.subarray(0, 9).toString('ascii')) ||
      !/%%EOF\s*$/.test(bytes.subarray(-1024).toString('latin1'))) throw invalid()
    // This is a deliberately conservative admission policy, not a malware scan.
    // Reject action and embedded-content dictionaries before an editor reviews
    // the document. A dedicated parser/scanner is required before public delivery.
    const pdf = bytes.toString('latin1').replace(/#[0-9a-f]{2}/gi, match => String.fromCharCode(parseInt(match.slice(1), 16)))
    if (/\/(?:JS|JavaScript|OpenAction|AA|Launch|RichMedia|EmbeddedFile|Filespec|AcroForm|XFA|SubmitForm|ImportData|GoToR|URI)\b/i.test(pdf)) throw invalid()
    return { document: bytes }
  }
  const formats: Record<string, string> = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'heif' }
  if (!Object.hasOwn(formats, mime)) throw invalid()
  try {
    const input = sharp(bytes, { limitInputPixels: 32_000_000, failOn: 'warning' })
    const meta = await input.metadata()
    if (meta.format !== formats[mime] || (meta.pages ?? 1) !== 1 || mime === 'image/avif' && meta.compression !== 'av1') throw invalid()
    const resize = (width: number) => input.clone().autoOrient().resize({ width, height: width, fit: 'inside', withoutEnlargement: true }).webp().toBuffer()
    // The deliverable original is decoded and re-encoded as well. Never serve
    // the untrusted upload bytes, including EXIF or trailing polyglot content.
    return { original: await input.clone().autoOrient().webp().toBuffer(), card: await resize(640), hero: await resize(1440) }
  } catch { throw invalid() }
}

export async function persistVariants(variants: Record<string, Buffer>): Promise<Manifest> {
  return Object.fromEntries(await Promise.all(Object.entries(variants).map(async ([key, bytes]) => [key, await store(bytes)])))
}

export async function loadVariant(hash: string) {
  const bytes = await readFile(blobPath(hash))
  if (digest(bytes) !== hash) throw new Error('Media integrity check failed')
  return bytes
}
