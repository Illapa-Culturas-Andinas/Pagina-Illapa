import { createLocalReq, type PayloadRequest, type ServerProps } from 'payload'
import { accessibleSites } from '../editorial/activeSite'
import { hasGlobalCapability } from '../access/permissions'
import { isAdministrator } from '../access/administrator'
import { ModuleLink } from './ModuleLink'

export async function modulesFor(req: PayloadRequest) {
  const [sites, administrator, users, roles, memberships, audit, templates, publishTemplates, siteAdmin, definitions] = await Promise.all([
    accessibleSites(req), isAdministrator({ req }), hasGlobalCapability(req, 'users.manage'),
    hasGlobalCapability(req, 'roles.manage'), hasGlobalCapability(req, 'memberships.manage'), hasGlobalCapability(req, 'audit.read'),
    hasGlobalCapability(req, 'templates.manage'), hasGlobalCapability(req, 'templates.publish'),
    hasGlobalCapability(req, 'sites.manage'), hasGlobalCapability(req, 'declarative.manage'),
  ])
  const landing = users || roles || memberships || audit
  const pages = sites.some(site => site.capabilities.includes('pages.read'))
  return [
    { href: '/admin/personas', match: '/admin/personas', title: 'Usuarios', visible: landing },
    { href: '/admin/editorial?modulo=categorias', match: 'modulo=categorias', title: 'Categorías',
      visible: administrator || pages || sites.some(site => site.capabilities.includes('categories.manage')) },
    { href: '/admin/editorial?modulo=paginas', match: 'modulo=paginas', title: 'Páginas', visible: administrator || pages },
    { href: '/admin/collections/templates', match: '/admin/collections/templates', title: 'Plantillas',
      visible: (templates || publishTemplates) && Object.hasOwn(req.payload.collections, 'templates') },
    { href: '/admin/configuracion', match: '/admin/configuracion', title: 'Configuración', secondary: true,
      visible: administrator || siteAdmin || definitions || pages || sites.some(site => site.capabilities.some(capability =>
        ['settings.manage', 'media.read', 'policies.manage', 'declarative.exposure'].includes(capability))) },
  ].filter(module => module.visible)
}

export async function ModuleLinks({ payload, user }: ServerProps) {
  if (!user || user.collection !== 'users') return null
  const modules = await modulesFor(await createLocalReq({ user }, payload))
  const list = (secondary: boolean) => modules.filter(module => Boolean(module.secondary) === secondary).map(module =>
    <li key={module.href}><ModuleLink href={module.href} match={module.match}>{module.title}</ModuleLink></li>)
  return <nav className="illapa-modules" aria-label="Módulos principales">
    <ul>{list(false)}</ul>
    {modules.some(module => module.secondary) && <ul className="illapa-modules__secondary">{list(true)}</ul>}
  </nav>
}
