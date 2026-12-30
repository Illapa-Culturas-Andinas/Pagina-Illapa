'use client'
import { browserApi } from '../shared/browserApi'
import { ConfirmButton, type ConfirmText } from '../shared/ConfirmButton'

/** Anular una clave: deja de valer al momento. */
export function KeyRevoke({ id, apiUrl, text }: { id: string; apiUrl: string; text: ConfirmText }) {
  return (
    <ConfirmButton
      text={text}
      action={async () =>
        (await browserApi(apiUrl).DELETE('/v1/keys/{id}', { params: { path: { id } } })).response.status
      }
    />
  )
}
