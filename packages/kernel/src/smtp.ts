/** Variables del correo saliente, las mismas en el CMS y en la API. */
export type SmtpEnv = Partial<Record<'SMTP_HOST' | 'SMTP_PORT' | 'SMTP_USER' | 'SMTP_PASSWORD' | 'SMTP_FROM', string>>

export interface SmtpSettings {
  host: string
  port: number
  user?: string
  password?: string
  /** Remitente configurado (`SMTP_FROM` o, en su defecto, la cuenta). */
  from?: string
}

/** Servidor de correo configurado; `null` sin `SMTP_HOST` (no se envía ningún correo). */
export function readSmtp(env: SmtpEnv = process.env): SmtpSettings | null {
  if (!env.SMTP_HOST) return null
  return {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    user: env.SMTP_USER || undefined,
    password: env.SMTP_PASSWORD || undefined,
    from: env.SMTP_FROM || env.SMTP_USER || undefined,
  }
}

/** Opciones de conexión para nodemailer: TLS directo solo en el puerto 465. */
export const smtpTransport = (smtp: SmtpSettings) => ({
  host: smtp.host,
  port: smtp.port,
  secure: smtp.port === 465,
  auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
})
