import type { Metadata } from 'next'
import { HomePage } from '../../features/home/home-page'

export const metadata: Metadata = { title: 'Illapa | Technical Preview', robots: { index: false, follow: false } }

export default function Page() { return <HomePage locale="en" /> }
