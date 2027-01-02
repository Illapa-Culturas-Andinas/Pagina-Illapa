/** Números del panel, siempre con separador de miles: en español se omite en los de cuatro cifras, y en una lista confunde. */
export const numberFormat = (language: string, decimals = 0) =>
  new Intl.NumberFormat(language, { maximumFractionDigits: decimals, useGrouping: true })
