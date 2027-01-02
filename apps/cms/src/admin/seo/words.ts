const plain = (value: unknown) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

/** Las palabras de un texto, sin tildes ni mayúsculas. */
export const words = (value: unknown): string[] => plain(value).match(/[\p{L}\p{N}]+/gu) ?? []

/** Artículos y nexos de tres letras o más en los idiomas de los sitios: no dicen de qué va una página. */
const empty = new Set('del los las una uno con por para the and for from with das dos uma com pelo pela'.split(' '))

/** Las que dicen de qué va: sin nexos ni palabras de una o dos letras, pero con las cifras («4 días»). */
export const significant = (value: unknown): string[] =>
  words(value).filter(word => (word.length > 2 && !empty.has(word)) || /\d/.test(word))
