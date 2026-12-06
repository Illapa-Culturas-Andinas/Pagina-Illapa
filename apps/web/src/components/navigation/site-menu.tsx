import type { PublicSettingsItem, PublicSettingsLink } from '../../../../../packages/contracts/public-settings-v2.ts'
import { marketPath } from '../../sites/market-path'
import type { MarketSite } from '../../sites/types'

function destination(item: PublicSettingsLink, site: MarketSite) {
  return item.kind === 'external' ? item.url : marketPath(site, item.pathname)
}

export function SiteMenu({ items, site }: { items: PublicSettingsItem[]; site: MarketSite }) {
  const visible = items.flatMap((item, index) => {
    const href = item.kind === 'group' ? null : destination(item, site)
    const children = item.children?.filter(child => destination(child, site)) ?? []
    return href || children.length ? [<li key={index}>
      {href ? <a href={href}>{item.label}</a> : <span>{item.label}</span>}
      {children.length > 0 && <SiteMenu items={children} site={site} />}
    </li>] : []
  })
  return visible.length > 0 ? <ul className="site-menu">{visible}</ul> : null
}
