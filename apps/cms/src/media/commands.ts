import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { APIError, createLocalReq, type PayloadRequest } from 'payload'
import { lockAuthority, preauthenticate, requireRole } from '../editorial/authority'
import { maxBytes, persistVariants, validatedVariants, variantManifest } from './storage'
import { attest } from '../operations/attestation'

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
  if (typeof value !== 'string' || !value.trim() || value.includes('\0') || value.length > 2000) throw new APIError(label, 400)
  return value.trim()
}

export async function uploadMedia(incoming: PayloadRequest, form: FormData) {
  const siteId = field(form.get('siteId'), 'siteId')
  const file = form.get('file')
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
  const rawURL = form.get('sourceUrl')
  const sourceUrl = rawURL ? field(rawURL, 'URL de procedencia inválida') : null
  if (sourceUrl) {
    const url = URL.canParse(sourceUrl) && new URL(sourceUrl)
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new APIError('URL de procedencia inválida', 400)
  }
  const previous = form.get('previousRevision')
  const previousRevision = previous === null ? null : field(previous, 'Revisión anterior requerida')
  if (!(file instanceof File) && !previousRevision) throw new APIError('Seleccione un archivo', 400)
  if (file instanceof File && file.size > maxBytes) throw new APIError('Archivo demasiado grande', 413)
  // Decode outside the shared authority lock. Permission is rechecked at commit.
  await preauthenticate(incoming)
  const eligible = await incoming.payload.db.pool.query(`SELECT 1 FROM site_memberships m JOIN sites s ON s.id=m.site_id
    WHERE s.site_id=$1 AND m.user_id=$2 AND m.role='editor' AND s.status<>'archived'`, [siteId, incoming.user!.id])
  if (!eligible.rows.length) throw new APIError('Sitio no disponible', 403)
  const window = await incoming.payload.db.pool.query(`INSERT INTO media_upload_windows AS w VALUES ($1,now(),1)
    ON CONFLICT (actor_id) DO UPDATE SET
      opened_at=CASE WHEN w.opened_at <= now()-interval '1 minute' THEN now() ELSE w.opened_at END,
      attempts=CASE WHEN w.opened_at <= now()-interval '1 minute' THEN 1 ELSE w.attempts+1 END
    WHERE w.attempts < 20 OR w.opened_at <= now()-interval '1 minute' RETURNING actor_id`, [incoming.user!.id])
  if (!window.rowCount) throw new APIError('Límite de cargas por minuto alcanzado', 429)
  const variants = file instanceof File && file.size > 0
    ? await validatedVariants(Buffer.from(await file.arrayBuffer()), file.type) : null
  if (file instanceof File && !file.size && !previousRevision) throw new APIError('Seleccione un archivo', 400)
  const newManifest = variants ? variantManifest(variants) : null
  return withAuthority(incoming, async (req, db) => {
    const sites = await db.execute<{ id: number; primary_locale: string }>(sql`SELECT id,primary_locale FROM sites WHERE site_id=${siteId} AND status <> 'archived' FOR SHARE`)
    const site = sites.rows[0]
    if (!site) throw new APIError('Sitio no disponible', 403)
    if (translations.some(item => item.locale === site.primary_locale)) throw new APIError('El idioma principal se registra en los campos obligatorios', 400)
    const actor = await requireRole(req, site.id, 'editor')
    let parentId: number | null = null
    let manifest = newManifest
    if (previousRevision) {
      const parent = await db.execute<{ id: number; manifest: typeof newManifest }>(sql`UPDATE media SET state='superseded' WHERE revision=${previousRevision}
        AND site_id=${site.id} AND state='returned' RETURNING id,manifest`)
      if (!parent.rows.length) throw new APIError('Revisión devuelta no disponible', 409)
      parentId = parent.rows[0].id
      manifest ??= parent.rows[0].manifest
    }
    if (!manifest) throw new APIError('Archivo requerido', 400)
    const revision = randomUUID()
    const { rows } = await db.execute<{ id: number }>(sql`INSERT INTO media
      (site_id,rights_holder,license,rights_evidence,revision,state,author_id,manifest,source_url,previous_revision)
      VALUES (${site.id},${holder},${license},${evidence},${revision},'draft',${actor},${JSON.stringify(manifest)}::jsonb,${sourceUrl},${previousRevision}) RETURNING id`)
    const id = rows[0].id
    await db.execute(sql`INSERT INTO media_locales (_parent_id,_locale,title,alt) VALUES (${id},${site.primary_locale}::_locales,${title},${alt})`)
    for (const item of translations) await db.execute(sql`INSERT INTO media_locales (_parent_id,_locale,title,alt)
      VALUES (${id},${item.locale}::_locales,${item.title},${item.alt})`)
    if (parentId) {
      await attest(db, 'media_events', { media_id: parentId, revision: previousRevision, action: 'supersede', actor_id: actor, site_id: site.id })
      await db.execute(sql`INSERT INTO media_events (media_id,revision,action,actor_id) VALUES (${parentId},${previousRevision},'supersede',${actor})`)
      await attest(db, 'media_events', { media_id: id, revision, action: 'correct', actor_id: actor, site_id: site.id })
      await db.execute(sql`INSERT INTO media_events (media_id,revision,action,actor_id) VALUES (${id},${revision},'correct',${actor})`)
    }
    try { if (variants) await persistVariants(variants, manifest) } catch {
      req.payload.logger.error({ event: 'media_store_failed' }, 'Private media storage unavailable')
      throw new APIError('Almacenamiento temporalmente no disponible', 503)
    }
    return { id, revision, state: 'draft' }
  })
}

export async function transitionMedia(incoming: PayloadRequest, id: number, revision: string, action: string, reason?: unknown) {
  const transitions = {
    submit: ['draft', 'in-review', 'editor'],
    return: ['in-review', 'returned', 'reviewer'],
    approve: ['in-review', 'approved', 'reviewer'],
    withdraw: ['published', 'withdrawn', 'publisher'],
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
    if (action === 'withdraw') {
      const explanation = field(reason, 'Motivo de retirada requerido')
      if (media.state !== before || media.revision !== revision) throw new APIError('Revisión publicada requerida', 409)
      await attest(db, 'media_withdrawals', { media_id: id, actor_id: actor, reason: explanation, site_id: media.site_id })
      const entry = await db.execute(sql`INSERT INTO media_withdrawals (media_id,actor_id,reason)
        VALUES (${id},${actor},${explanation}) ON CONFLICT DO NOTHING RETURNING media_id`)
      if (!entry.rows.length) throw new APIError('Revisión ya retirada', 409)
      await attest(db, 'media_events', { media_id: id, revision, action: 'withdraw', actor_id: actor, site_id: media.site_id })
      await db.execute(sql`INSERT INTO media_events (media_id,revision,action,actor_id)
        VALUES (${id},${revision},'withdraw',${actor})`)
      return { id, revision, state: after }
    }
    if (media.status === 'archived' || action === 'publish' && media.status !== 'active' || media.state !== before || media.revision !== revision) throw new APIError('Estado o versión no vigente', 409)
    if (role === 'reviewer' && actor === media.author_id) throw new APIError('El autor no puede revisar', 403)
    if (action === 'publish') {
      const grants = await db.execute(sql`SELECT 1 FROM site_memberships m JOIN users u ON u.id=m.user_id
        WHERE m.user_id=${media.reviewer_id} AND m.site_id=${media.site_id} AND m.role='reviewer'
        AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)`)
      if (!grants.rows.length) throw new APIError('Revisión sin autoridad vigente', 409)
    }
    await db.execute(sql`UPDATE media SET state=${after}, reviewer_id=${action === 'approve' ? actor : media.reviewer_id}, updated_at=now() WHERE id=${id}`)
    await attest(db, 'media_events', { media_id: id, revision, action, actor_id: actor, site_id: media.site_id })
    await db.execute(sql`INSERT INTO media_events (media_id,revision,action,actor_id) VALUES (${id},${revision},${action},${actor})`)
    return { id, revision, state: after }
  })
}
