import { componentSchemaVersions, componentTypes } from '../../../../../../../packages/contracts/components-v1.ts'
import { isPublicComponentsV2 } from '../../../../../../../packages/contracts/public-navigation-v2.ts'
import { publicResponse } from '../../../../public/http'
import { parseComponentsV2Query } from '../../../../public/navigation-v2-query'
import { PublicReadError } from '../../../../public/query'

export function GET(request: Request) {
  return publicResponse(async () => {
    parseComponentsV2Query(request.url)
    const result = { schemaVersion: 2, components: componentTypes.map(type => ({
      type, versions: Array.from({ length: componentSchemaVersions[type] }, (_, index) => index + 1),
    })) }
    if (!isPublicComponentsV2(result)) throw new PublicReadError(503)
    return result
  })
}
