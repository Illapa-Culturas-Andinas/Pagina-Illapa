'use client'

import { MarketRouteError } from '../../../components/layout/market-route-error'

export default function Error({ retry }: { retry: () => void }) {
  return <MarketRouteError locale="es" retry={retry} />
}
