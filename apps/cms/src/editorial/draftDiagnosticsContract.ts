export type EditorialDiagnostic = {
  path: string
  code: 'invalid-content' | 'link-unavailable' | 'link-unpublished' | 'media-unavailable' | 'media-withdrawn' |
    'route-invalid' | 'route-conflict' | 'route-change-undocumented'
  severity: 'error'
  message: string
}

export type DraftDiagnostics = {
  siteId: string
  id: string
  collection: 'pages'
  version: string
  state: string
  diagnostics: EditorialDiagnostic[]
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const codes = new Set(['invalid-content', 'link-unavailable', 'link-unpublished', 'media-unavailable', 'media-withdrawn',
  'route-invalid', 'route-conflict', 'route-change-undocumented'])

/** Boundary check before presenting a server response in the client. */
export function isDraftDiagnostics(value: unknown): value is DraftDiagnostics {
  if (!object(value)) return false
  return Object.keys(value).every(key => ['siteId', 'id', 'collection', 'version', 'state', 'diagnostics'].includes(key)) &&
    typeof value.siteId === 'string' && typeof value.id === 'string' && value.collection === 'pages' &&
    typeof value.version === 'string' && typeof value.state === 'string' && Array.isArray(value.diagnostics) &&
    value.diagnostics.every(item => object(item) &&
      Object.keys(item).every(key => ['path', 'code', 'severity', 'message'].includes(key)) &&
      typeof item.path === 'string' && item.path.length > 0 && typeof item.code === 'string' && codes.has(item.code) &&
      item.severity === 'error' && typeof item.message === 'string')
}
