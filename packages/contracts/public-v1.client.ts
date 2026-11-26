// Generated from public-v1.openapi.json by generate-public-v1.mjs. Do not edit.
import { requestPublicV1, parsePublicV1Json, validatePublicV1Image, readPublicV1Image, finishPublicV1Response } from './public-v1.runtime.ts'
export { PublicV1HttpError, PublicV1ContractError, PublicV1NetworkError, PublicV1TimeoutError } from './public-v1.runtime.ts'
export type PublicLink = { "collection": "tours" | "destinations" | "experiences" | "articles" | "pages"; "pathname": string; "title": string }
export type RichNode = { "type": "root" | "paragraph" | "heading" | "quote" | "list" | "listitem" | "linebreak" | "span" | "text" | "link"; "children"?: Array<RichNode>; "text"?: string; "format"?: number; "tag"?: string; "pathname"?: string; "listType"?: string; "start"?: number; "value"?: number; "checked"?: boolean }
export type ProseSection = { "type": "prose"; "heading": string; "body": RichNode }
export type SelectionSection = { "type": "selection"; "heading": string; "items": Array<PublicLink> }
export type GovernedImageSection = { "type": "governed-image"; "heading": string; "image": { "title": string; "alt": string; "urls"?: { "original": string; "card": string; "hero": string } } }
export type ContentTours = { "schemaVersion": 1; "siteId": string; "pathname": string; "title": string; "summary": string; "body": RichNode; "seo": { "title": string; "description": string; "indexIntent": "noindex" | "index"; "openGraphTitle"?: string; "openGraphDescription"?: string }; "breadcrumbs": Array<{ "pathname": string; "title": string }>; "contextualLinks": Array<{ "label": string; "target": PublicLink }>; "related": { "tours"?: Array<PublicLink>; "destinations"?: Array<PublicLink>; "experiences"?: Array<PublicLink>; "articles"?: Array<PublicLink>; "pages"?: Array<PublicLink> }; "highlights": Array<{ "target": PublicLink; "caption"?: string }>; "collection": "tours"; "details": { "durationDays": number; "difficulty"?: "easy" | "moderate" | "challenging" | "expert"; "itinerary": Array<{ "stage": number; "title": string; "description": RichNode }>; "inclusions": Array<string>; "exclusions": Array<string>; "faq": Array<{ "question": string; "answer": string }> } }
export type ContentDestinations = { "schemaVersion": 1; "siteId": string; "pathname": string; "title": string; "summary": string; "body": RichNode; "seo": { "title": string; "description": string; "indexIntent": "noindex" | "index"; "openGraphTitle"?: string; "openGraphDescription"?: string }; "breadcrumbs": Array<{ "pathname": string; "title": string }>; "contextualLinks": Array<{ "label": string; "target": PublicLink }>; "related": { "tours"?: Array<PublicLink>; "destinations"?: Array<PublicLink>; "experiences"?: Array<PublicLink>; "articles"?: Array<PublicLink>; "pages"?: Array<PublicLink> }; "highlights": Array<{ "target": PublicLink; "caption"?: string }>; "collection": "destinations"; "details": { "geographicDescription": string; "parent": PublicLink | null } }
export type ContentExperiences = { "schemaVersion": 1; "siteId": string; "pathname": string; "title": string; "summary": string; "body": RichNode; "seo": { "title": string; "description": string; "indexIntent": "noindex" | "index"; "openGraphTitle"?: string; "openGraphDescription"?: string }; "breadcrumbs": Array<{ "pathname": string; "title": string }>; "contextualLinks": Array<{ "label": string; "target": PublicLink }>; "related": { "tours"?: Array<PublicLink>; "destinations"?: Array<PublicLink>; "experiences"?: Array<PublicLink>; "articles"?: Array<PublicLink>; "pages"?: Array<PublicLink> }; "highlights": Array<{ "target": PublicLink; "caption"?: string }>; "collection": "experiences"; "details": { "activityIdentity": string } }
export type ContentArticles = { "schemaVersion": 1; "siteId": string; "pathname": string; "title": string; "summary": string; "body": RichNode; "seo": { "title": string; "description": string; "indexIntent": "noindex" | "index"; "openGraphTitle"?: string; "openGraphDescription"?: string }; "breadcrumbs": Array<{ "pathname": string; "title": string }>; "contextualLinks": Array<{ "label": string; "target": PublicLink }>; "related": { "tours"?: Array<PublicLink>; "destinations"?: Array<PublicLink>; "experiences"?: Array<PublicLink>; "articles"?: Array<PublicLink>; "pages"?: Array<PublicLink> }; "highlights": Array<{ "target": PublicLink; "caption"?: string }>; "collection": "articles"; "details": { "primaryTopic": string; "searchIntent": string; "authorName": string; "editorialKind": "guide" | "pillar" | "cluster" | "comparison"; "sources": Array<{ "label": string; "url": string; "consultedAt": string }>; "reviewedAt"?: string; "contentUpdatedAt"?: string } }
export type ContentPages = { "schemaVersion": 1; "siteId": string; "pathname": string; "title": string; "summary": string; "body": RichNode; "seo": { "title": string; "description": string; "indexIntent": "noindex" | "index"; "openGraphTitle"?: string; "openGraphDescription"?: string }; "breadcrumbs": Array<{ "pathname": string; "title": string }>; "contextualLinks": Array<{ "label": string; "target": PublicLink }>; "related": { "tours"?: Array<PublicLink>; "destinations"?: Array<PublicLink>; "experiences"?: Array<PublicLink>; "articles"?: Array<PublicLink>; "pages"?: Array<PublicLink> }; "highlights": Array<{ "target": PublicLink; "caption"?: string }>; "collection": "pages"; "details": { "pageKind": "home" | "institutional" | "commercial-hub" | "library"; "sections": Array<ProseSection | SelectionSection | GovernedImageSection> } }
export type PublicContentV1 = ContentTours | ContentDestinations | ContentExperiences | ContentArticles | ContentPages
export type ContentListing = { "schemaVersion": 1; "siteId": string; "model": "tours" | "destinations" | "experiences" | "articles" | "pages"; "page": number; "nextPage": number | null; "truncated": boolean; "items": Array<{ "title": string; "pathname": string; "summary": string }> }
export type TermListing = { "schemaVersion": 1; "siteId": string; "model": "categories" | "tags"; "page": number; "nextPage": number | null; "truncated": boolean; "items": Array<{ "title": string; "slug": string }> }
export type PublicListingV1 = ContentListing | TermListing
export type PublicSettingsV1 = { "schemaVersion": 1; "siteId": string; "title": string; "tagline"?: string; "locale"?: "en" | "es" | "pt"; "contact"?: { "name"?: string; "email"?: string; "phone"?: string }; "seo"?: { "title"?: string; "description"?: string; "indexIntent"?: "unspecified" | "noindex" }; "mainNavigation": Array<{ "label": string; "pathname": string }>; "footerNavigation": Array<{ "label": string; "pathname": string }> }
export type Error400 = { "error": { "code": "INVALID_REQUEST"; "message": "Invalid request" } }
export type Error404 = { "error": { "code": "NOT_FOUND"; "message": "Content unavailable" } }
export type Error503 = { "error": { "code": "UNAVAILABLE"; "message": "Service unavailable" } }
export type GetContentParams = { siteId: string; pathname: string }
export type GetListingParams = { siteId: string; model: "tours" | "destinations" | "experiences" | "articles" | "pages" | "categories" | "tags"; category?: string; tag?: string; page?: number; limit?: number }
export type GetSettingsParams = { siteId: string }
export type GetImageParams = { siteId: string; pathname: string; section: number; variant: "original" | "card" | "hero"; generation: string }
export type HeadImageParams = { siteId: string; pathname: string; section: number; variant: "original" | "card" | "hero"; generation: string }

export class PublicV1Client {
  readonly baseUrl: string
  readonly fetcher: typeof fetch
  readonly timeoutMs: number
  constructor(baseUrl: string, fetcher: typeof fetch = fetch, timeoutMs = 10000) { this.baseUrl = baseUrl; this.fetcher = fetcher; this.timeoutMs = timeoutMs }
  private request(method: string, path: string, params: Record<string, string | number | undefined>): Promise<Response> {
    return requestPublicV1(this.fetcher, this.baseUrl, method, path, params, this.timeoutMs)
  }
  async getContent(params: GetContentParams): Promise<PublicContentV1> {
    const response = await this.request("GET", "/public/v1/content", params)
    return parsePublicV1Json(response, "content", this.timeoutMs, params) as Promise<PublicContentV1>
  }
  async getListing(params: GetListingParams): Promise<PublicListingV1> {
    const response = await this.request("GET", "/public/v1/listing", params)
    return parsePublicV1Json(response, "listing", this.timeoutMs, params) as Promise<PublicListingV1>
  }
  async getSettings(params: GetSettingsParams): Promise<PublicSettingsV1> {
    const response = await this.request("GET", "/public/v1/settings", params)
    return parsePublicV1Json(response, "settings", this.timeoutMs, params) as Promise<PublicSettingsV1>
  }
  async getImage(params: GetImageParams): Promise<ArrayBuffer> {
    const response = await this.request("GET", "/public/v1/image", params)
    return readPublicV1Image(response, this.timeoutMs)
  }
  async headImage(params: HeadImageParams): Promise<void> {
    const response = await this.request("HEAD", "/public/v1/image", params)
    validatePublicV1Image(response)
    finishPublicV1Response(response)
    return
  }
}
