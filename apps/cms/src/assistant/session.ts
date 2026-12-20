/**
 * Token de sesión de quien hace la petición, para que el asistente actúe en el CMS con sus
 * permisos. Payload ya validó la sesión (y su origen) al poner `req.user`; aquí solo se toma
 * el mismo token: de la cabecera Authorization o, en el panel, de la cookie de sesión.
 */
export function sessionToken(headers: Headers, cookiePrefix = 'payload'): string | null {
  const authorization = headers.get('Authorization') ?? ''
  const fromHeader = /^(?:JWT|Bearer) (\S+)$/.exec(authorization)?.[1]
  if (fromHeader) return fromHeader
  const name = `${cookiePrefix}-token`
  for (const part of (headers.get('Cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name && value.length) return decodeURIComponent(value.join('=')) || null
  }
  return null
}
