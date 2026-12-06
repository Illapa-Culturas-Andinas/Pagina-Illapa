// Generado por generate-public-v2.mjs a partir del contrato OpenAPI. No editar.
import { PublicV2Transport } from './public-v2.runtime.ts'
import type { PublicRouteV2, PublicCategoriesV2, PublicListingV2, PublicComponentsV2 } from './public-navigation-v2.ts'
import type { PublicPageV2 } from './public-page-v2.ts'
import type { PublicSettingsV2 } from './public-settings-v2.ts'
export type { PublicRouteV2, PublicCategoriesV2, PublicListingV2, PublicComponentsV2, PublicPageV2, PublicSettingsV2 }
export { PublicV2ContractError, PublicV2HttpError, PublicV2UnavailableError } from './public-v2.runtime.ts'
export type GetRouteParams = { siteId: string; path: string }
export type GetCategoriesParams = { siteId: string }
export type GetListingParams = { siteId: string; category: string; limit?: number; cursor?: string }
export type GetPageParams = { siteId: string; pathname: string }
export type GetSettingsParams = { siteId: string }
export type GetSettingsImageParams = { siteId: string; brand: "favicon"; variant: "original" | "card" | "hero"; generation: string }
export type HeadSettingsImageParams = { siteId: string; brand: "favicon"; variant: "original" | "card" | "hero"; generation: string }

export class PublicV2Client {
  private readonly transport: PublicV2Transport

  constructor(origin: string, fetcher: typeof fetch = fetch, timeoutMs = 10000) {
    this.transport = new PublicV2Transport(origin, fetcher, timeoutMs)
  }

  getRoute(params: GetRouteParams): Promise<PublicRouteV2> {
    return this.transport.request("getRoute", "GET", "/public/v2/route", params, ["siteId","path"])
  }
  getCategories(params: GetCategoriesParams): Promise<PublicCategoriesV2> {
    return this.transport.request("getCategories", "GET", "/public/v2/categories", params, ["siteId"])
  }
  getListing(params: GetListingParams): Promise<PublicListingV2> {
    return this.transport.request("getListing", "GET", "/public/v2/listing", params, ["siteId","category","limit","cursor"])
  }
  getComponents(): Promise<PublicComponentsV2> {
    return this.transport.request("getComponents", "GET", "/public/v2/components", {}, [])
  }
  getPage(params: GetPageParams): Promise<PublicPageV2> {
    return this.transport.request("getPage", "GET", "/public/v2/page", params, ["siteId","pathname"])
  }
  getSettings(params: GetSettingsParams): Promise<PublicSettingsV2> {
    return this.transport.request("getSettings", "GET", "/public/v2/settings", params, ["siteId"])
  }
  getSettingsImage(params: GetSettingsImageParams): Promise<ArrayBuffer> {
    return this.transport.request("getSettingsImage", "GET", "/public/v2/settings/image", params, ["siteId","brand","variant","generation"])
  }
  headSettingsImage(params: HeadSettingsImageParams): Promise<void> {
    return this.transport.request("headSettingsImage", "HEAD", "/public/v2/settings/image", params, ["siteId","brand","variant","generation"])
  }
}
