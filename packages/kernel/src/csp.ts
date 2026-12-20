/** El origen de una dirección, o `null` si falta o no es una dirección. */
export const originOf = (value: string | null | undefined): string | null => {
  try {
    return value ? new URL(value).origin : null
  } catch {
    return null
  }
}

/** Nonce de una respuesta: imposible de adivinar y distinto cada vez. */
export const newNonce = (): string => Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString('base64')

/**
 * `script-src` estricto: solo se ejecutan los guiones que llevan el nonce de la respuesta y los que
 * estos cargan. En desarrollo React evalúa código para depurar.
 */
export const scriptSource = (nonce: string, development: boolean): string =>
  `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ''}`

/** Las cabeceras de la petición con la política añadida: de ahí lee el nonce quien renderiza la página. */
export function withPolicy(request: Headers, policy: string): Headers {
  const headers = new Headers(request)
  headers.set('Content-Security-Policy', policy)
  return headers
}
