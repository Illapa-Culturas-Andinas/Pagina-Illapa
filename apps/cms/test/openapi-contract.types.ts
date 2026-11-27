/** Compile time contract check, run by `pnpm typecheck`: the generated client
 * types must stay interchangeable with the handwritten wire types. No runtime.
 */
import type * as generated from '../../../packages/contracts/public-v1.client.ts'
import type { PublicV1HttpError } from '../../../packages/contracts/public-v1.client.ts'
import type { PublicContentV1 } from '../../../packages/contracts/public-content-v1.ts'
import type { PublicListingV1, PublicSettingsV1, PublicTermV1 } from '../../../packages/contracts/public-catalog-v1.ts'
import type { DeclarativeField, PublicRecordsV1, PublicRecordV1 } from '../../../packages/contracts/public-declarative-v1.ts'
import type { PublicErrorV1 } from '../../../packages/contracts/public-errors-v1.ts'

/** `true` only when each type is assignable to the other. */
type Same<A, B> = [A] extends [B] ? [B] extends [A] ? true : false : false
type Value<T extends generated.DeclarativeField['type']> = Extract<generated.DeclarativeField, { type: T }>['value']

export const contractTypes: {
  content: Same<generated.PublicContentV1, PublicContentV1>
  listing: Same<generated.PublicListingV1, PublicListingV1>
  settings: Same<generated.PublicSettingsV1, PublicSettingsV1>
  term: Same<generated.PublicTermV1, PublicTermV1>
  field: Same<generated.DeclarativeField, DeclarativeField>
  records: Same<generated.PublicRecordsV1, PublicRecordsV1>
  record: Same<generated.PublicRecordV1, PublicRecordV1>
  error: Same<generated.Error400 | generated.Error404 | generated.Error503, PublicErrorV1>
  errorBody: Same<PublicV1HttpError['body'], PublicErrorV1 | null>
  // The discriminant narrows the value.
  integerValue: Same<Value<'integer'>, number>
  booleanValue: Same<Value<'boolean'>, boolean>
  dateValue: Same<Value<'date'>, string>
} = {
  content: true, listing: true, settings: true, term: true, field: true, records: true, record: true,
  error: true, errorBody: true, integerValue: true, booleanValue: true, dateValue: true,
}
