import '../globals.css'
import { SiteDocument, siteMetadata } from '../../components/site-document'

export const generateMetadata = () => siteMetadata('pt')

export default function PortugueseLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <SiteDocument locale="pt" chrome>{children}</SiteDocument>
}
