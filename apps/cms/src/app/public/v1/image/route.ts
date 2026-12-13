import { imageResponse } from '../../../../public/image-response'
import { parseImageQuery } from '../../../../public/query'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const serve = (request: Request) => imageResponse(request, parseImageQuery)
export { serve as GET, serve as HEAD }
