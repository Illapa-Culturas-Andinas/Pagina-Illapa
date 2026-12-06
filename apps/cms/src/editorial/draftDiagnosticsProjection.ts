import { APIError, type Field } from 'payload'
import { assertHomeRoute, normalizePathname } from '../routing/pathname.ts'
import { validateContent, type Reference } from './content.ts'
import type { EditorialDiagnostic } from './draftDiagnosticsContract.ts'

export type DraftDiagnosticResolvers = {
  authorize: (reference: Reference) => Promise<void>
  withdrawn: (reference: Reference) => Promise<boolean>
  route: (pathname: string) => Promise<RouteState>
}

/** Same-site route ownership as publication sees it. */
export type RouteState = { taken: boolean; published: string | null }

const problem = (path: string, code: EditorialDiagnostic['code'], message: string): EditorialDiagnostic => ({
  path: path || 'content', code, severity: 'error', message,
})

function invalidContent(error: unknown): EditorialDiagnostic {
  const message = error instanceof Error ? error.message : 'Contenido inválido.'
  const detail = message.replace(/^Contenido inválido:\s*/, '')
  const candidate = detail.split(/\s/, 1)[0]
  const path = /^[a-zA-Z][\w.]*$/.test(candidate) ? candidate : 'content'
  return problem(path, 'invalid-content', message)
}

const filled = (value: unknown) => typeof value === 'string' && !!value.trim()

/** The route rules submit and publish apply, without reserving or changing any
 * claim. A missing pathname is already reported by the completeness validator.
 */
async function routeDiagnostics(content: Record<string, unknown>, route: DraftDiagnosticResolvers['route']): Promise<EditorialDiagnostic[]> {
  if (content.pathname == null) return []
  const found: EditorialDiagnostic[] = []
  const invalid = (error: unknown) => found.push(problem('pathname', 'route-invalid', (error as Error).message))
  try { assertHomeRoute('pages', content) } catch (error) { invalid(error) }
  let pathname: string
  try { pathname = normalizePathname(content.pathname) } catch (error) { invalid(error); return found }
  const { taken, published } = await route(pathname)
  if (taken) found.push(problem('pathname', 'route-conflict', 'La ruta ya pertenece a otro contenido de este sitio.'))
  const change = content.routeChange as { reason?: unknown; note?: unknown; decision?: unknown } | null | undefined
  if (published && published !== pathname &&
    (!filled(change?.reason) || !filled(change?.note) || !['replace', 'redirect-proposal'].includes(String(change?.decision)))) {
    found.push(problem('routeChange', 'route-change-undocumented', 'Cambiar una URL publicada exige motivo, decisión y nota de impacto revisados.'))
  }
  return found
}

/** Reuses the workflow's draft and publication validators. Only diagnostics are
 * returned: no editor content, rich-text tree, asset URL or renderable block DTO.
 */
/** `effective`: components the revision publishes (TER-47); references of the
 * others are retained editorial data, diagnosed for site and shape only. */
export async function diagnosePageContent(fields: Field[], content: Record<string, unknown>, resolvers: DraftDiagnosticResolvers, effective?: Set<number> | null): Promise<EditorialDiagnostic[]> {
  let references: Reference[]
  try { references = validateContent(fields, content, false, effective) } catch (error) { return [invalidContent(error)] }

  const diagnostics: EditorialDiagnostic[] = []
  try { validateContent(fields, content, true, effective) } catch (error) { diagnostics.push(invalidContent(error)) }

  diagnostics.push(...await routeDiagnostics(content, resolvers.route))

  // Sequential checks bound outstanding database work and retain editorial order.
  for (const reference of references) {
    try { await resolvers.authorize(reference) } catch (error) {
      if (!(error instanceof APIError) || ![400, 409].includes(error.status)) throw error
      if (reference.collection === 'media') {
        const withdrawn = await resolvers.withdrawn(reference)
        diagnostics.push(problem(reference.path, withdrawn ? 'media-withdrawn' : 'media-unavailable', withdrawn
          ? `El medio #${reference.id} fue retirado; sustituya la referencia antes de publicar.`
          : `El medio #${reference.id} no está disponible para este sitio, estado editorial o uso.`))
      } else {
        const unpublished = error.message.startsWith('Publique primero')
        diagnostics.push(problem(reference.path, unpublished ? 'link-unpublished' : 'link-unavailable', unpublished
          ? `El destino ${reference.collection} #${reference.id} todavía no está publicado.`
          : `La referencia ${reference.collection} #${reference.id} no está disponible en este sitio.`))
      }
    }
  }
  return diagnostics
}
