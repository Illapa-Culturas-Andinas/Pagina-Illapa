'use client'
import { useTranslation } from '@payloadcms/ui'
import { useEffect, useState } from 'react'
import { messagesFor } from '../shared/messages'

// Debe coincidir con `totpCookie` de collections/users/twoFactor.ts.
const cookie = 'cms-totp'

/**
 * Código de verificación en la pantalla de acceso. El formulario de Payload solo envía correo
 * y contraseña, así que el código viaja en una cookie de un solo uso, limitada a la petición
 * de inicio de sesión y de dos minutos de vida.
 */
export function TotpLoginField() {
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const [code, setCode] = useState('')

  useEffect(() => {
    const secure = location.protocol === 'https:' ? '; Secure' : ''
    const life = code.length === 6 ? 120 : 0
    document.cookie = `${cookie}=${code}; Path=/api/users/login; Max-Age=${life}; SameSite=Strict${secure}`
  }, [code])

  return (
    <div className="cms-totp-login">
      <label htmlFor="cms-totp-code">{text.twoFactorLogin}</label>
      <input
        id="cms-totp-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={event => setCode(event.target.value.replace(/\D/g, ''))}
        placeholder="000000"
      />
      <p>{text.twoFactorLoginHelp}</p>
    </div>
  )
}
