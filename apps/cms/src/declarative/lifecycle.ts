/** TER-42 publication rules for declarative records: pure and browser-safe.
 *
 * The states, roles and evidence tables are the TER-9 editorial ones, so TER-44
 * policies apply unchanged. Only the content adapter differs: a declarative
 * revision is an immutable `declarative_events` snapshot instead of a Payload
 * native version. `withdraw` and `archive` exist only for declarative records.
 */
import type { Attribute, AttributeType } from './schema.ts'

export const declarativeModel = 'declarative-entries'
export const workflowActions = ['submit', 'approve', 'reject', 'return', 'publish', 'withdraw', 'archive'] as const
export type WorkflowAction = typeof workflowActions[number]
export type EditorialState = 'draft' | 'in-review' | 'approved' | 'rejected' | 'published'
export type SiteRole = 'editor' | 'reviewer' | 'publisher'

/** Same separation of duties as TER-9: editors prepare, reviewers decide,
 * publishers expose or retire. Global administration grants none of them. */
export const transitionRole: Record<WorkflowAction, SiteRole> = {
  submit: 'editor', return: 'editor', approve: 'reviewer', reject: 'reviewer',
  publish: 'publisher', withdraw: 'publisher', archive: 'publisher',
}

/** States from which each action may start. Withdraw and archive depend on the
 * publication ledger, not on the working state. */
export const allowedFrom: Record<WorkflowAction, readonly EditorialState[] | 'any'> = {
  submit: ['draft', 'rejected'], approve: ['in-review'], reject: ['in-review'],
  return: ['in-review', 'approved', 'rejected'], publish: ['approved'], withdraw: 'any', archive: 'any',
}

export function isWorkflowAction(value: unknown): value is WorkflowAction {
  return workflowActions.some(action => action === value)
}

export function canStart(action: WorkflowAction, state: EditorialState): boolean {
  const states = allowedFrom[action]
  return states === 'any' || states.includes(state)
}

/** Actions a member could attempt now. Advisory for the panel only: the server
 * re-checks authority, quorum, separation and evidence under its lock. */
export function availableActions(input: { state: EditorialState; roles: readonly string[]; archived: boolean;
  published: boolean; authored: boolean; siteStatus: string }): WorkflowAction[] {
  if (input.archived || input.siteStatus === 'archived') return []
  return workflowActions.filter(action => {
    if (!input.roles.includes(transitionRole[action])) return false
    if ((action === 'approve' || action === 'reject') && input.authored) return false
    if (action === 'publish' && input.siteStatus !== 'active') return false
    if (action === 'withdraw') return input.published
    return canStart(action, input.state)
  })
}

export type PublicField = { key: string; label: string; type: AttributeType; value: string | number | boolean }

/** Only attributes explicitly marked public, in definition order. Optional
 * values that were never set are omitted; private values never leave. */
export function publicFields(attributes: readonly Attribute[], values: Readonly<Record<string, string | number | boolean>>): PublicField[] {
  return attributes.filter(attribute => attribute.isPublic && Object.hasOwn(values, attribute.key))
    .map(({ key, label, type }) => ({ key, label, type, value: values[key] }))
}
