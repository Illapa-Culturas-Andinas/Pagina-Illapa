import { imageResponse } from '../../../../../public/image-response'
import { parseSettingsImageQuery } from '../../../../../public/query'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const serve = (request: Request) => imageResponse(request, parseSettingsImageQuery)
export { serve as GET, serve as HEAD }
