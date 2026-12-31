import type { Integration } from '@platform/contracts/client'
import { bodyOf, parametersOf } from '../../core/integrations.js'

export type Lead = Integration['Lead']
export type LeadsPage = Integration['LeadsPage']
export type NewLead = Integration['NewLead']
export type LeadReceipt = Integration['LeadReceipt']

/** Lo que pide el CRM: desde dónde seguir, de qué mercado y cuántos leads. */
export interface LeadsQuery {
  after?: string
  siteId?: string
  limit: number
}

export const validateQuery = parametersOf<LeadsQuery>('/v1/leads', 'query')
export const validateLead = bodyOf<NewLead>('NewLead')
