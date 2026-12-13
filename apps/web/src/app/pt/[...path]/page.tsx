import { marketRoute, type MarketRouteProps } from '../../../components/layout/market-route'

const route = marketRoute('pt')
export const generateMetadata = route.generateMetadata

export default function Page(props: MarketRouteProps) { return <route.Page {...props} /> }
