import { Montserrat, Roboto } from 'next/font/google'

/** Tipografías del sitio, servidas desde el propio dominio. Las variables las consume styles/tokens.css. */
const montserrat = Montserrat({ subsets: ['latin'], variable: '--font-montserrat', display: 'swap' })
const roboto = Roboto({ subsets: ['latin'], weight: ['400', '700', '800'], variable: '--font-roboto', display: 'swap' })

export const fontVariables = `${montserrat.variable} ${roboto.variable}`
