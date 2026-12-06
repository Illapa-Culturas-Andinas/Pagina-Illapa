import '../globals.css'
import { SiteDocument, siteMetadata } from '../../components/site-document'

export const generateMetadata = () => siteMetadata('en')

export default function EnglishLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <SiteDocument locale="en" chrome>{children}</SiteDocument>
}
