/** Lista separada por comas de una variable de entorno, sin espacios ni elementos vacíos. */
export const csv = (value: string | null | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)

/** Una dirección base sin barras al final, lista para añadirle una ruta. */
export const withoutTrailingSlash = (url: string): string => url.replace(/\/+$/, '')
