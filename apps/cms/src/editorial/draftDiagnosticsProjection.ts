import { APIError, type Field } from 'payload'
import { validateContent, type Reference } from './content.ts'
import type { EditorialDiagnostic } from './draftDiagnosticsContract.ts'

export type DraftDiagnosticResolvers = {
  authorize: (reference: Reference) => Promise<void>
  withdrawn: (reference: Reference) => Promise<boolean>
}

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

/** Reuses the workflow's draft and publication validators. Only diagnostics are
 * returned: no editor content, rich-text tree, asset URL or renderable block DTO.
 */
export async function diagnosePageContent(fields: Field[], content: Record<string, unknown>, resolvers: DraftDiagnosticResolvers): Promise<EditorialDiagnostic[]> {
  let references: Reference[]
  try { references = validateContent(fields, content, false) } catch (error) { return [invalidContent(error)] }

  const diagnostics: EditorialDiagnostic[] = []
  try { validateContent(fields, content, true) } catch (error) { diagnostics.push(invalidContent(error)) }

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
