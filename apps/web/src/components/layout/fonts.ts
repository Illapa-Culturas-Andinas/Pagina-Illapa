import { Inter, Manrope } from 'next/font/google'

/** Tipografías del sitio, servidas desde el propio dominio. Las variables las consume styles/tokens.css. */
const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' })
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })

export const fontVariables = `${manrope.variable} ${inter.variable}`
