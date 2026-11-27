/** Public v1 error envelopes. No Payload or server imports.
 *
 * JSON routes answer these exact bodies; the image route answers an empty body.
 * The CMS response helper is compared with the published schemas in tests.
 */
import { exact } from './public-content-v1.ts'

export const publicErrorsV1 = {
  400: { code: 'INVALID_REQUEST', message: 'Invalid request' },
  404: { code: 'NOT_FOUND', message: 'Content unavailable' },
  503: { code: 'UNAVAILABLE', message: 'Service unavailable' },
} as const
type Status = keyof typeof publicErrorsV1
export type PublicErrorV1 = { [K in Status]: { error: typeof publicErrorsV1[K] } }[Status]

/** True only for the envelope that belongs to this HTTP status. */
export function isPublicErrorV1(status: number, value: unknown): value is PublicErrorV1 {
  if (!Object.hasOwn(publicErrorsV1, status) || !exact(value, ['error']) || !exact(value.error, ['code', 'message'])) return false
  const expected = publicErrorsV1[status as Status]
  return value.error.code === expected.code && value.error.message === expected.message
}
