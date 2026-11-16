import type { Metadata } from 'next'
import { HomePage } from '../../features/home/home-page'

export const metadata: Metadata = { title: 'Illapa | Vista previa técnica', robots: { index: false, follow: false } }

export default function Page() { return <HomePage locale="es" /> }
