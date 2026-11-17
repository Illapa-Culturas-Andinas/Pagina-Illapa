import '../globals.css'
import { SiteDocument } from '../../components/site-document'

export default function SpanishLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <SiteDocument locale="es">{children}</SiteDocument>
}
