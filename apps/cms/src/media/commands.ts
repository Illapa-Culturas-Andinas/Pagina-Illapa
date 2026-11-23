import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { APIError, createLocalReq, type PayloadRequest } from 'payload'
import { lockAuthority, preauthenticate, requireRole } from '../editorial/authority'
import { maxBytes, persistVariants, validatedVariants } from './storage'

async function withAuthority<T>(incoming: PayloadRequest, run: (req: PayloadRequest, db: Awaited<ReturnType<typeof lockAuthority>>) => Promise<T>) {
  await preauthenticate(incoming)
  if (incoming.transactionID) throw new APIError('Media command owns its transaction', 400)
  const req = await createLocalReq({ user: incoming.user! }, incoming.payload)
  const tx = await req.payload.db.beginTransaction()
  if (tx == null) throw new APIError('Transaction required', 503)
  req.transactionID = tx
  try {
    const result = await run(req, await lockAuthority(req))
    await req.payload.db.commitTransaction(tx)
    return result
  } catch (error) {
    await req.payload.db.rollbackTransaction(tx)
    throw error
  }
}

function field(value: unknown, label: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2000) throw new APIError(label, 400)
  return value.trim()
}

export async function uploadMedia(incoming: PayloadRequest, form: FormData) {
  const siteId = field(form.get('siteId'), 'siteId')
  const file = form.get('file')
  if (!(file instanceof File)) throw new APIError('Seleccione un archivo', 400)
  if (file.size > maxBytes) throw new APIError('Archivo demasiado grande', 413)
  const title = field(form.get('title'), 'Título requerido')
  const alt = field(form.get('alt'), 'Texto alternativo o descripción del documento requerido')
  const holder = field(form.get('rightsHolder'), 'Titular requerido')
  const license = field(form.get('license'), 'Licencia requerida')
  const evidence = field(form.get('rightsEvidence'), 'Evidencia de derechos requerida')
  const translations = (['en', 'es', 'pt'] as const).flatMap(locale => {
    const translatedTitle = form.get('title_' + locale)
    const translatedAlt = form.get('alt_' + locale)
    if (!translatedTitle && !translatedAlt) return []
    return [{ locale, title: field(translatedTitle, 'Título traducido requerido'), alt: field(translatedAlt, 'Alt traducido requerido') }]
  })
  // Decode outside the shared authority lock. Permission is rechecked at commit.
  await preauthenticate(incoming)
  const eligible = await incoming.payload.db.pool.query(`SELECT 1 FROM site_memberships m JOIN sites s ON s.id=m.site_id
    WHERE s.site_id=$1 AND m.user_id=$2 AND m.role='editor' AND s.status<>'archived'`, [siteId, incoming.user!.id])
  if (!eligible.rows.length) throw new APIError('Sitio no disponible', 403)
  const variants = await validatedVariants(Buffer.from(await file.arrayBuffer()), file.type)
  const manifest = await persistVariants(variants)
  return withAuthority(incoming, async (req, db) => {
    const sites = await db.execute<{ id: number; primary_locale: string }>(sql`SELECT id,primary_locale FROM sites WHERE site_id=${siteId} AND status <> 'archived' FOR SHARE`)
    const site = sites.rows[0]
    if (!site) throw new APIError('Sitio no disponible', 403)
    if (translations.some(item => item.locale === site.primary_locale)) throw new APIError('El idioma principal se registra en los campos obligatorios', 400)
    const actor = await requireRole(req, site.id, 'editor')
    const revision = randomUUID()
    const { rows } = await db.execute<{ id: number }>(sql`INSERT INTO media
      (site_id,rights_holder,license,rights_evidence,revision,state,author_id,manifest)
      VALUES (${site.id},${holder},${license},${evidence},${revision},'draft',${actor},${JSON.stringify(manifest)}::jsonb) RETURNING id`)
    const id = rows[0].id
    await db.execute(sql`INSERT INTO media_locales (_parent_id,_locale,title,alt) VALUES (${id},${site.primary_locale}::_locales,${title},${alt})`)
    for (const item of translations) await db.execute(sql`INSERT INTO media_locales (_parent_id,_locale,title,alt)
      VALUES (${id},${item.locale}::_locales,${item.title},${item.alt})`)
    return { id, revision, state: 'draft' }
  })
}

export async function transitionMedia(incoming: PayloadRequest, id: number, revision: string, action: string) {
  const transitions = {
    submit: ['draft', 'in-review', 'editor'],
    return: ['in-review', 'draft', 'reviewer'],
    approve: ['in-review', 'approved', 'reviewer'],
    publish: ['approved', 'published', 'publisher'],
  } as const
  if (!Object.hasOwn(transitions, action) || !Number.isSafeInteger(id) || id <= 0 || typeof revision !== 'string') throw new APIError('Comando inválido', 400)
  const [before, after, role] = transitions[action as keyof typeof transitions]
  return withAuthority(incoming, async (req, db) => {
    const { rows } = await db.execute<{ site_id: number; status: string; author_id: number; reviewer_id: number; state: string; revision: string }>(sql`
      SELECT m.*, s.status FROM media m JOIN sites s ON m.site_id=s.id WHERE m.id=${id} FOR UPDATE OF m FOR SHARE OF s`)
    const media = rows[0]
    if (!media) throw new APIError('Medio no disponible', 403)
    const actor = await requireRole(req, media.site_id, role)
    if (media.status === 'archived' || action === 'publish' && media.status !== 'active' || media.state !== before || media.revision !== revision) throw new APIError('Estado o versión no vigente', 409)
    if (role === 'reviewer' && actor === media.author_id) throw new APIError('El autor no puede revisar', 403)
    if (action === 'publish') {
      const grants = await db.execute(sql`SELECT 1 FROM site_memberships m JOIN users u ON u.id=m.user_id
        WHERE m.user_id=${media.reviewer_id} AND m.site_id=${media.site_id} AND m.role='reviewer'
        AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)`)
      if (!grants.rows.length) throw new APIError('Revisión sin autoridad vigente', 409)
    }
    await db.execute(sql`UPDATE media SET state=${after}, reviewer_id=${action === 'approve' ? actor : media.reviewer_id}, updated_at=now() WHERE id=${id}`)
    await db.execute(sql`INSERT INTO media_events (media_id,revision,action,actor_id) VALUES (${id},${revision},${action},${actor})`)
    return { id, revision, state: after }
  })
}
