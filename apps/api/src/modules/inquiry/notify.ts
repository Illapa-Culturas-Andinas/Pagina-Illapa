import nodemailer from 'nodemailer'
import type { Inquiry } from './contract.js'
import type { InquiryDelivery } from './delivery.js'

/** Aviso por correo de cada consulta: a quién, desde qué cuenta y por qué servidor. */
export interface NotifyConfig {
  host: string
  port: number
  user?: string
  password?: string
  from: string
  to: string[]
}

export function readNotifyConfig(env = process.env): NotifyConfig | undefined {
  const to = (env.INQUIRY_NOTIFY_TO ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(value => /^[^\s@,]+@[^\s@,]+$/.test(value))
  if (!env.SMTP_HOST || !to.length) return undefined
  return {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    user: env.SMTP_USER || undefined,
    password: env.SMTP_PASSWORD || undefined,
    from: env.SMTP_FROM || env.SMTP_USER || to[0],
    to,
  }
}

/** Conexión con el servidor de correo. */
export const smtp = (config: NotifyConfig) =>
  nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    auth: config.user ? { user: config.user, pass: config.password } : undefined,
    connectionTimeout: 4000,
    socketTimeout: 4000,
  })

const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').slice(0, 120)

/** El mensaje que recibe ventas. Texto plano: lo que escribió la persona nunca se interpreta como HTML. */
export function inquiryMail(inquiry: Inquiry, id: string) {
  return {
    subject: `Nueva consulta (${oneLine(inquiry.siteId)}): ${oneLine(inquiry.name)}`,
    replyTo: inquiry.email,
    text: `Sitio: ${inquiry.siteId}\nNombre: ${inquiry.name}\nCorreo: ${inquiry.email}\n\n${inquiry.message}\n\n— Consulta ${id}. Responda a este correo para escribir a la persona.`,
  }
}

/** Entrega por SMTP. Si el servidor no responde, la cola de entrega lo reintenta más tarde. */
export function mailDelivery(config: NotifyConfig): InquiryDelivery {
  const transport = smtp(config)
  return {
    async deliver(id, inquiry) {
      await transport.sendMail({ from: config.from, to: config.to, ...inquiryMail(inquiry, id) })
    },
  }
}
