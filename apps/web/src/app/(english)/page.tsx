import { generateHomeMetadata, HomePage } from '../../features/home/home-page'

export const generateMetadata = () => generateHomeMetadata('en', 'Illapa | Technical Preview')

export default function Page() { return <HomePage locale="en" /> }
