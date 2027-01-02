import { NavHamburger, NavWrapper } from '@payloadcms/next/client'
import Link from 'next/link'
import type { PayloadRequest, SanitizedPermissions, ServerProps, VisibleEntities } from 'payload'
import { apiAccess, isAdmin } from '../../shared/access'
import { activeSite } from '../../shared/activeSite'
import { say, type Label } from '../../shared/i18n'
import { messagesFor } from '../shared/messages'
import { Icon } from './Icon'
import { buildMenu, mainTemplates } from './menu'
import { NavLinks } from './NavLinks'

type Props = ServerProps & { req?: PayloadRequest; visibleEntities?: VisibleEntities }

/** Menú lateral del panel. Sustituye al de Payload, que lista las colecciones una a una. */
export async function Nav({ payload, req, permissions, visibleEntities }: Props) {
  if (!req?.user) return null
  const text = messagesFor(req.i18n.language)
  const readable = (kind: keyof Pick<SanitizedPermissions, 'collections' | 'globals'>, slug: string) =>
    Boolean(visibleEntities?.[kind].includes(slug as never) && permissions?.[kind]?.[slug]?.read)
  const named = (label: unknown, slug: string) =>
    typeof label === 'string' ? label : label && typeof label === 'object' ? say(req, label as Label) : slug
  const site = activeSite(req)
  const mine = { req, overrideAccess: false, depth: 0, pagination: false } as const
  const [{ docs: templates }, { docs: categories }] = await Promise.all([
    payload.find({
      collection: 'templates',
      ...mine,
      select: { key: true },
      where: { key: { in: mainTemplates.map(({ key }) => key) } },
    }),
    payload.find({
      collection: 'categories',
      ...mine,
      select: { path: true },
      where: site ? { site: { equals: site } } : {},
    }),
  ])
  const groups = buildMenu({
    text,
    isAdmin: isAdmin(req.user as Parameters<typeof isAdmin>[0]),
    usesApi: apiAccess(req.user) !== null,
    site,
    templates,
    categories,
    collections: payload.config.collections
      .filter(({ slug }) => readable('collections', slug))
      .map(({ slug, labels }) => ({ slug, label: named(labels.plural, slug) })),
    globals: payload.config.globals
      .filter(({ slug }) => readable('globals', slug))
      .map(({ slug, label }) => ({ slug, label: named(label, slug) })),
  })
  return (
    <NavWrapper baseClass="nav">
      <nav className="nav__wrap" aria-label={text.navLabel}>
        <NavLinks groups={groups} />
        <div className="cms-nav cms-nav--end">
          <Link href="/admin/logout" prefetch={false}>
            <Icon name="logout" />
            {text.logout}
          </Link>
        </div>
      </nav>
      <div className="nav__header">
        <div className="nav__header-content">
          <NavHamburger baseClass="nav" />
        </div>
      </div>
    </NavWrapper>
  )
}
