// Technology-independent shape; no unlicensed scraping or live provider calls.
export type ReviewSource = 'google' | 'tripadvisor'

export interface ExternalReview {
  readonly source: ReviewSource
  readonly externalId: string
  readonly rating: number
  readonly excerpt: string | null
  readonly originalUrl: string | null
}

export interface ReviewProvider {
  readonly source: ReviewSource
  listForPlace(externalPlaceId: string): Promise<ReadonlyArray<ExternalReview>>
}
