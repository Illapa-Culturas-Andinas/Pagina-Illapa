import { mailTransport, type MailConfig } from '../../core/mail.client.js'
import type { StoredInquiry } from './inquiry.contract.js'
import type { InquiryDelivery } from './inquiry.outbox.js'

const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').slice(0, 120)

/** El mensaje que recibe ventas. Texto plano: lo que escribió la persona nunca se interpreta como HTML. */
export function inquiryMail(inquiry: StoredInquiry, id: string) {
  const { source, partner } = inquiry
  const sender = partner ? `Enviada por: ${oneLine(partner)}\n` : ''
  const page = source ? `${source.tour ? 'Tour' : 'Página'}: ${oneLine(source.title)} (${oneLine(source.path)})\n` : ''
  return {
    subject: `Nueva consulta (${oneLine(inquiry.siteId)}): ${oneLine(inquiry.name)}`,
    replyTo: inquiry.email,
    text: `Sitio: ${inquiry.siteId}\nNombre: ${inquiry.name}\nCorreo: ${inquiry.email}\n${sender}${page}\n${inquiry.message}\n\n— Consulta ${id}. Responda a este correo para escribir a la persona.`,
  }
}

/** Entrega por SMTP. Si el servidor no responde, la cola de entrega lo reintenta más tarde. */
export function mailDelivery(config: MailConfig): InquiryDelivery {
  const transport = mailTransport(config)
  return {
    async deliver(id, inquiry) {
      await transport.sendMail({ from: config.from, to: config.to, ...inquiryMail(inquiry, id) })
    },
  }
}
