import { mailTransport, type MailConfig } from '../../core/mail.client.js'
import type { ClaimRecord } from './claim.contract.js'
import type { ClaimMail } from './claim.repository.js'

/** Datos del proveedor que encabezan la hoja: razón social, RUC y domicilio, en una línea. */
export const readProvider = (env = process.env) => env.CLAIM_PROVIDER?.trim() || undefined

type Language = ClaimRecord['claim']['language']
const labels = {
  en: {
    book: 'Claims book',
    sheet: 'Claim sheet',
    date: 'Date',
    provider: 'Provider',
    consumer: 'Consumer',
    document: 'Document',
    phone: 'Phone',
    address: 'Address',
    guardian: 'Parent or guardian',
    kind: { claim: 'Claim', complaint: 'Complaint' },
    good: { product: 'Product', service: 'Service' },
    amount: 'Amount claimed',
    tripDate: 'Date of the trip',
    detail: 'Detail',
    request: 'Request',
    answer: 'Response from the provider',
    copy: 'This is the copy of your claim sheet. We will answer within fifteen (15) business days.',
    notice:
      'Filing a claim does not prevent you from using other means of dispute resolution, nor is it a prior requirement for filing a complaint with INDECOPI.',
  },
  es: {
    book: 'Libro de reclamaciones',
    sheet: 'Hoja de reclamación',
    date: 'Fecha',
    provider: 'Proveedor',
    consumer: 'Consumidor',
    document: 'Documento',
    phone: 'Teléfono',
    address: 'Domicilio',
    guardian: 'Padre, madre o apoderado',
    kind: { claim: 'Reclamo', complaint: 'Queja' },
    good: { product: 'Producto', service: 'Servicio' },
    amount: 'Monto reclamado',
    tripDate: 'Fecha del viaje',
    detail: 'Detalle',
    request: 'Pedido',
    answer: 'Respuesta del proveedor',
    copy: 'Esta es la copia de su hoja de reclamación. Le responderemos en un plazo no mayor a quince (15) días hábiles.',
    notice:
      'La formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI.',
  },
  pt: {
    book: 'Livro de reclamações',
    sheet: 'Folha de reclamação',
    date: 'Data',
    provider: 'Fornecedor',
    consumer: 'Consumidor',
    document: 'Documento',
    phone: 'Telefone',
    address: 'Endereço',
    guardian: 'Pai, mãe ou responsável',
    kind: { claim: 'Reclamação', complaint: 'Queixa' },
    good: { product: 'Produto', service: 'Serviço' },
    amount: 'Valor reclamado',
    tripDate: 'Data da viagem',
    detail: 'Detalhe',
    request: 'Pedido',
    answer: 'Resposta do fornecedor',
    copy: 'Esta é a cópia da sua folha de reclamação. Responderemos em até quinze (15) dias úteis.',
    notice:
      'A apresentação da reclamação não impede o recurso a outras vias de solução de controvérsias nem é requisito prévio para apresentar uma denúncia ao INDECOPI.',
  },
} satisfies Record<Language, unknown>

const when = (value: string, language: Language) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Lima' }).format(
    new Date(value),
  )

/** La hoja en texto plano: lo que escribió la persona nunca se interpreta como HTML. */
export function claimSheet(record: ClaimRecord, provider?: string) {
  const { claim } = record
  const text = labels[claim.language]
  const line = (label: string, value?: string) => (value ? `${label}: ${value}` : null)
  return [
    `${text.book.toUpperCase()} — ${text.sheet} N.º ${record.number}`,
    line(text.date, when(record.createdAt, claim.language)),
    line(text.provider, provider),
    '',
    line(text.consumer, `${claim.firstName} ${claim.lastName}`),
    line(text.document, `${claim.documentType.toUpperCase()} ${claim.documentNumber}`),
    line(text.phone, claim.phone),
    line('E-mail', claim.email),
    line(text.address, claim.address),
    line(text.guardian, claim.guardian),
    '',
    `${text.kind[claim.kind]} · ${text.good[claim.goodType]}: ${claim.service}`,
    line(text.amount, claim.amount),
    line(text.tripDate, claim.tripDate),
    '',
    `${text.detail}:`,
    claim.detail,
    '',
    `${text.request}:`,
    claim.request,
    ...(record.response ? ['', `${text.answer} (${when(record.respondedAt!, claim.language)}):`, record.response] : []),
  ]
    .filter(row => row !== null)
    .join('\n')
}

/** El correo de una hoja: la copia al registrarla o la respuesta del proveedor. */
export function claimMessage({ record, what }: ClaimMail, provider?: string) {
  const text = labels[record.claim.language]
  return {
    subject: `${what === 'copy' ? text.sheet : text.answer} N.º ${record.number}`,
    text: `${what === 'copy' ? `${text.copy}\n\n` : ''}${claimSheet(record, provider)}\n\n${text.notice}`,
  }
}

/** Envío por SMTP al consumidor, con copia oculta a la empresa. */
export function claimMailer(config: MailConfig, provider?: string) {
  const transport = mailTransport(config)
  return async (mail: ClaimMail) => {
    await transport.sendMail({
      from: config.from,
      to: mail.record.claim.email,
      bcc: config.to,
      replyTo: config.to[0],
      ...claimMessage(mail, provider),
    })
  }
}
