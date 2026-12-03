import { generateHomeMetadata, HomePage } from '../../features/home/home-page'

export const generateMetadata = () => generateHomeMetadata('pt', 'Illapa | Prévia técnica')

export default function Page() { return <HomePage locale="pt" /> }
