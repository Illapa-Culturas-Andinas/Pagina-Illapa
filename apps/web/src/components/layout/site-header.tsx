import type { PublicSettingsV2 } from '../../../../../packages/contracts/public-settings-v2.ts'
import type { HomeLanguage } from '../../adapters/public-home'
import { resolveCmsAssetUrl } from '../../adapters/public-page-v2'
import { translations } from '../../i18n'
import type { MarketSite } from '../../sites/types'
import { MarketNavigation } from '../navigation/market-navigation'
import { SiteMenu } from '../navigation/site-menu'

export function SiteHeader({ site, settings, languages }: { site: MarketSite; settings: PublicSettingsV2 | null; languages: HomeLanguage[] }) {
  const copy = translations[settings?.locale ?? site.locale]
  const logo = settings?.logo && resolveCmsAssetUrl(settings.logo.urls.card)
  return <header className="site-header">
    <MarketNavigation locale={site.locale} languages={languages} />
    {settings && <div className="site-header__content">
      <a className="site-brand" href={site.legacyPrefix}>
        {/* eslint-disable-next-line @next/next/no-img-element -- Serve the governed URL directly so withdrawing the asset takes effect immediately. */}
        {logo ? <img src={logo} alt={settings.logo?.alt || settings.title} width={144} height={56} /> : <strong>{settings.title}</strong>}
      </a>
      {settings.headerMode === 'brand-and-tagline' && settings.tagline && <p>{settings.tagline}</p>}
      {settings.mainNavigation.length > 0 && <nav aria-label={copy.navigation.primary}>
        <SiteMenu items={settings.mainNavigation} site={site} />
      </nav>}
    </div>}
  </header>
}
