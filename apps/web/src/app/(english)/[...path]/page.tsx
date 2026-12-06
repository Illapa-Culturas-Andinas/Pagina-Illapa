import { marketRoute, type MarketRouteProps } from '../../../components/layout/market-route'

const route = marketRoute('en')
export const generateMetadata = route.generateMetadata

export default function Page(props: MarketRouteProps) { return <route.Page {...props} /> }
