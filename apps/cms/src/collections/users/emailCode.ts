import { createHmac, randomInt } from 'node:crypto'
import { SharedLimiter } from '@platform/kernel/rate-limit'
import { APIError, type PayloadRequest } from 'payload'
import { brandName } from '../../shared/brand.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'

/**
 * Códigos de un solo uso por correo: la alternativa a la aplicación de autenticación. Se guarda
 * solo la huella del código (tabla `login_codes`), nunca el código, y cada cuenta tiene como mucho
 * uno vigente. La tabla se toca con el `pool`, fuera de la transacción del inicio de sesión: esa
 * se deshace al pedir el código, y con ella se perdería el que se acaba de enviar.
 */
export const codeMinutes = 10
/** Fallos que admite un código antes de dejar de valer. */
export const codeAttempts = 5
/** Códigos que se envían a una cuenta cada 15 minutos: sin tope, sirve para inundar un buzón. */
const sends = { limit: 5, windowMs: 15 * 60_000 }

type Query = (text: string, values: unknown[]) => Promise<{ rows: unknown[]; rowCount?: number | null }>
/** Para qué se pidió el código: uno de acceso no sirve para activar o desactivar los dos pasos. */
export type CodePurpose = 'login' | 'account'

const digest = (secret: string, userId: number | string, purpose: CodePurpose, code: string) =>
  createHmac('sha256', secret).update(`login-code:${purpose}:${userId}:${code}`).digest('hex')

/** Código nuevo para la cuenta; el anterior deja de valer. */
export async function issueCode(query: Query, secret: string, userId: number | string, purpose: CodePurpose) {
  const code = String(randomInt(1_000_000)).padStart(6, '0')
  await query('DELETE FROM login_codes WHERE until <= now()', [])
  await query(
    `INSERT INTO login_codes (user_id, digest, attempts, until)
     VALUES ($1, $2, 0, now() + $3 * interval '1 minute')
     ON CONFLICT (user_id) DO UPDATE SET digest = excluded.digest, attempts = 0, until = excluded.until`,
    [Number(userId), digest(secret, userId, purpose, code), codeMinutes],
  )
  return code
}

/** `true` una sola vez por código. Cada intento cuenta antes de comparar: en paralelo tampoco hay más de cinco. */
export async function redeemCode(
  query: Query,
  secret: string,
  userId: number | string,
  purpose: CodePurpose,
  code: string,
): Promise<boolean> {
  if (!/^\d{6}$/.test(code)) return false
  const tried = await query(
    'UPDATE login_codes SET attempts = attempts + 1 WHERE user_id = $1 AND until > now() AND attempts < $2 RETURNING user_id',
    [Number(userId), codeAttempts],
  )
  if (!tried.rows.length) return false
  const used = await query('DELETE FROM login_codes WHERE user_id = $1 AND digest = $2 RETURNING user_id', [
    Number(userId),
    digest(secret, userId, purpose, code),
  ])
  return used.rows.length > 0
}

const queryOf =
  (req: PayloadRequest): Query =>
  (text, values) =>
    req.payload.db.pool.query(text, values)

let sendLimiter: SharedLimiter | undefined

/** Envía un código nuevo a la cuenta. Si el correo no sale, lo dice: no se entra sin él. */
export async function sendCode(
  req: PayloadRequest,
  user: { id: number | string; email: string },
  purpose: CodePurpose,
) {
  sendLimiter ??= new SharedLimiter({ ...sends, table: 'rate_limit_windows', query: queryOf(req) })
  if (!(await sendLimiter.allow(`loginCode:${user.id}`))) throw new APIError(say(req, errors.tooManyAttempts), 429)
  const code = await issueCode(queryOf(req), req.payload.secret, user.id, purpose)
  try {
    await req.payload.sendEmail({
      to: user.email,
      subject: say(req, errors.codeSubject(brandName())),
      text: say(req, errors.codeBody(code, codeMinutes)),
    })
  } catch (error) {
    req.payload.logger.error({ err: error, msg: '[two-factor] no se pudo enviar el código por correo' })
    throw new APIError(say(req, errors.codeNotSent), 503)
  }
}

export const checkCode = (req: PayloadRequest, userId: number | string, purpose: CodePurpose, code: string) =>
  redeemCode(queryOf(req), req.payload.secret, userId, purpose, code)
