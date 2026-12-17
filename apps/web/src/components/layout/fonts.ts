import { Fraunces, Inter } from 'next/font/google'

/** Tipografías del sitio, servidas desde el propio dominio. Las variables las consume styles/tokens.css. */
const fraunces = Fraunces({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['opsz', 'SOFT'],
  variable: '--font-fraunces',
  display: 'swap',
})
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })

export const fontVariables = `${fraunces.variable} ${inter.variable}`
