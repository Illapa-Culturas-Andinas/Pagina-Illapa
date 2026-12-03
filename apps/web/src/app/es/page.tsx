import { generateHomeMetadata, HomePage } from '../../features/home/home-page'

export const generateMetadata = () => generateHomeMetadata('es', 'Illapa | Vista previa técnica')

export default function Page() { return <HomePage locale="es" /> }
