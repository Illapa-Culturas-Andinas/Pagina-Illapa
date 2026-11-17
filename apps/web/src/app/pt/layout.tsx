import '../globals.css'
import { SiteDocument } from '../../components/site-document'

export default function PortugueseLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <SiteDocument locale="pt">{children}</SiteDocument>
}
