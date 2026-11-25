import { apiDocsSpec } from '../../../api-docs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export function GET(request: Request): Response { return apiDocsSpec(request) }
