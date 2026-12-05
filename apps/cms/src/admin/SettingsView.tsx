import { DefaultTemplate } from '@payloadcms/next/templates'
import type { AdminViewServerProps } from 'payload'
import { hasGlobalCapability } from '../access/permissions'
import { isAdministrator } from '../access/administrator'
import { accessibleSites } from '../editorial/activeSite'
import type { SiteCapability } from '../access/capabilities'

export async function SettingsView(props: AdminViewServerProps) {
  const { req } = props.initPageResult
  const [sites, administrator, siteAdmin, definitions] = await Promise.all([
    accessibleSites(req), isAdministrator({ req }), hasGlobalCapability(req, 'sites.manage'),
    hasGlobalCapability(req, 'declarative.manage'),
  ])
  const has = (...capabilities: SiteCapability[]) => administrator || sites.some(site =>
    capabilities.some(capability => site.capabilities.includes(capability)))
  const entries = [
    { href: '/admin/collections/sites', title: 'Sitios', visible: siteAdmin },
    { href: '/admin/editorial?modulo=ajustes', title: 'Ajustes del sitio', visible: has('settings.manage', 'pages.read') },
    { href: '/admin/medios', title: 'Biblioteca de medios', visible: has('media.read') },
    { href: '/admin/collections/editorial-policies', title: 'Políticas editoriales', visible: has('policies.manage') },
    { href: '/admin/collections/policy-delegations', title: 'Delegaciones de políticas', visible: administrator },
    { href: '/admin/editorial?modulo=heredado', title: 'Contenido heredado', visible: has('pages.read') },
    { href: '/admin/collections/declarative-definitions', title: 'Definiciones declarativas', visible: definitions || has('pages.read', 'declarative.exposure') },
    { href: '/admin/collections/declarative-entries', title: 'Registros declarativos', visible: has('pages.read') },
    { href: '/admin/collections/declarative-exposures', title: 'Exposición de registros', visible: has('declarative.exposure', 'pages.read') },
  ].filter(entry => entry.visible)
  return <DefaultTemplate {...props} {...props.initPageResult}>
    <main className="illapa-settings">
      <header><h1>Configuración</h1></header>
      {entries.length ? <ul className="illapa-settings__group">
        {entries.map(entry => <li key={entry.href}><a href={entry.href}>{entry.title}</a></li>)}
      </ul> : <p>No hay funciones de configuración disponibles para su cuenta.</p>}
    </main>
  </DefaultTemplate>
}
