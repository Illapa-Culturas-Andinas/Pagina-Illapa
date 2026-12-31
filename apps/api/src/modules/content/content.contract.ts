import type { Integration } from '@platform/contracts/client'
import { parametersOf } from '../../core/integrations.js'

export type Site = Integration['Site']
export type Category = Integration['Category']
export type Tour = Integration['Tour']
export type TourSummary = Integration['TourSummary']
export type Page = Integration['Page']
export type PageSummary = Integration['PageSummary']

/** Filtros de una lista. Los de duración y precio solo existen en la de tours; `type`, solo en la de páginas. */
export interface ListQuery {
  siteId?: string
  type?: string
  categoryId?: number
  search?: string
  minDays?: number
  maxDays?: number
  maxPrice?: number
  updatedAfter?: string
  after?: string
  limit: number
}

const wellFormed = parametersOf<ListQuery>('/v1/pages', 'query')
const wellFormedTours = parametersOf<ListQuery>('/v1/tours', 'query')
/** El patrón admite el 31 de febrero o la hora 25; la fecha, no. */
const realDate = ({ updatedAfter }: ListQuery) => updatedAfter === undefined || !Number.isNaN(Date.parse(updatedAfter))

export const validPages = (query: unknown): query is ListQuery => wellFormed(query) && realDate(query)
export const validTours = (query: unknown): query is ListQuery => wellFormedTours(query) && realDate(query)
export const validCategories = parametersOf<Pick<ListQuery, 'siteId'>>('/v1/categories', 'query')
export const validId = parametersOf<{ id: number }>('/v1/pages/{id}', 'path')
