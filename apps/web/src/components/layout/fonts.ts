import localFont from 'next/font/local'

/**
 * Tipografías del sitio. Los archivos están en el repositorio (fonts/, con su licencia): ni la
 * compilación ni el navegador dependen de un tercero. Las variables las consume styles/tokens.css.
 */
const manrope = localFont({
  src: './fonts/manrope-latin.woff2',
  weight: '200 800',
  variable: '--font-manrope',
  display: 'swap',
})
const inter = localFont({
  src: './fonts/inter-latin.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
})

export const fontVariables = `${manrope.variable} ${inter.variable}`
