import { sql } from '@payloadcms/db-postgres'
import { APIError, type PayloadRequest } from 'payload'
import { currentActor, transactionDB } from './authority'
import { additionalReviewCapability } from '../access/capabilities'
import { requireSiteCapability } from '../access/permissions'
import { quorumReached } from './reviewPolicy'

type SubmissionPolicy = {
  id: string
  reviewers: number
  independent_publisher: boolean
  extra_reviewer_role: keyof typeof additionalReviewCapability | null
  review_only: boolean
}

/** ADR-006/007 policy scope (site × collection × profile): the latest revision
 * for the page profile, else the latest for the collection. The same SQL
 * function decides in the submission trigger, so both layers agree. */
export async function selectedPolicy(req: PayloadRequest, site: number, slug: string, profile: string | null = null) {
  const db = await transactionDB(req)
  const result = await db.execute<{ id: number | null }>(sql`SELECT illapa_current_policy(s.site_id, ${slug}, ${profile}) AS id
    FROM sites s WHERE s.id=${site}`)
  return result.rows[0]?.id ?? null
}

export async function directPublicationPolicy(req: PayloadRequest, site: number, collection: string, profile: unknown) {
  const actor = await currentActor(req)
  if (actor.role === 'administrator') return null
  if (collection !== 'pages' || typeof profile !== 'string') throw new APIError('La política no permite la publicación directa.', 403)
  const db = await transactionDB(req)
  const { rows } = await db.execute<{ id: number | null }>(sql`SELECT illapa_direct_policy(${site}, ${collection}, ${profile}) AS id`)
  if (!rows[0]?.id) throw new APIError('La política no permite la publicación directa para este perfil.', 403)
  return rows[0].id
}

// The submit event identifies the round even when an editor returns and resubmits
// the same native version. Historical submissions have a NULL policy reference.
export async function checkPolicy(req: PayloadRequest, slug: string, site: number, id: string, version: string,
  action: 'approve' | 'publish', actor: number, author: number) {
  const db = await transactionDB(req)
  const scope = sql`collection=${slug} AND document_id=${id} AND version_id=${version}`
  const { rows: [policy] } = await db.execute<SubmissionPolicy>(sql`
    SELECT s.id,p.reviewers::integer,p.independent_publisher,p.extra_reviewer_role,p.review_only FROM
      (SELECT id,policy_id FROM editorial_events WHERE ${scope} AND action='submit' ORDER BY id DESC LIMIT 1) s
    JOIN editorial_policies p ON p.id=s.policy_id`)
  if (!policy) return 'approved'
  if (action === 'publish' && policy.review_only) throw new APIError('Policy does not allow publication', 409)
  const extra = policy.extra_reviewer_role ? additionalReviewCapability[policy.extra_reviewer_role] : null
  if (action === 'approve' && extra) await requireSiteCapability(req, site, extra)
  const votes = await db.execute<{ actor_id: number; active: boolean }>(sql`SELECT actor_id,
    illapa_can_editorial(e.actor_id, ${site}, ${slug}, 'approve')
      AND (${extra}::text IS NULL OR illapa_has_site_capability(e.actor_id, ${site}, ${extra})) AS active
    FROM editorial_events e WHERE ${scope} AND action='approve' AND id>${policy.id}`)
  if (votes.rows.some(v => !v.active || v.actor_id === author)) throw new APIError('Review authority changed; return and resubmit', 409)
  const reviewers = votes.rows.map(v => v.actor_id)
  if (action === 'approve') {
    const result = quorumReached(policy.reviewers, reviewers, actor)
    if (result === 'duplicate') throw new APIError('Reviewer already voted in this round', 409)
    return result
  }
  if (new Set(reviewers).size < policy.reviewers) throw new APIError('Reviewer quorum required', 409)
  if (policy.independent_publisher && (actor === author || reviewers.includes(actor))) throw new APIError('Independent publisher required', 403)
  return 'approved'
}
