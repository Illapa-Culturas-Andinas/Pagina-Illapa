import { apiDocsAsset } from '../../../../api-docs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request, context: { params: Promise<{ asset: string }> }): Promise<Response> {
  return apiDocsAsset(request, (await context.params).asset)
}
