import { apiDocsPage } from '../../api-docs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export function GET(request: Request): Response { return apiDocsPage(request) }
