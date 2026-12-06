import '../globals.css'
import { SiteDocument, siteMetadata } from '../../components/site-document'

export const generateMetadata = () => siteMetadata('es')

export default function SpanishLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <SiteDocument locale="es" chrome>{children}</SiteDocument>
}
