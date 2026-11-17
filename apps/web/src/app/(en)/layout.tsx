import '../globals.css'
import { SiteDocument } from '../../components/site-document'

export default function EnglishLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <SiteDocument locale="en">{children}</SiteDocument>
}
