'use client'
import { browserApi } from '../shared/browserApi'
import { ConfirmButton, type ConfirmText } from '../shared/ConfirmButton'

/** Borrar una consulta. */
export function InquiryDelete({ id, apiUrl, text }: { id: string; apiUrl: string; text: ConfirmText }) {
  return (
    <ConfirmButton
      text={text}
      action={async () =>
        (await browserApi(apiUrl).DELETE('/v1/inquiries/{id}', { params: { path: { id } } })).response.status
      }
    />
  )
}
