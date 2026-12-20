import { csv } from '@platform/kernel/env'
import { readSmtp, smtpTransport, type SmtpSettings } from '@platform/kernel/smtp'
import nodemailer from 'nodemailer'

/** Correo saliente de la API: desde qué cuenta, por qué servidor y a qué buzones de la empresa. */
export interface MailConfig extends SmtpSettings {
  from: string
  to: string[]
}

export function readMailConfig(env = process.env): MailConfig | undefined {
  const to = csv(env.INQUIRY_NOTIFY_TO).filter(value => /^[^\s@,]+@[^\s@,]+$/.test(value))
  const server = readSmtp(env)
  if (!server || !to.length) return undefined
  return { ...server, from: server.from ?? to[0], to }
}

/** Conexión con el servidor de correo. */
export const mailTransport = (config: MailConfig) =>
  nodemailer.createTransport({ ...smtpTransport(config), connectionTimeout: 4000, socketTimeout: 4000 })
