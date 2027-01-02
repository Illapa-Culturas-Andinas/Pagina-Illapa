import type { messagesFor } from '../shared/messages.ts'

export type IconName =
  | 'home'
  | 'results'
  | 'tour'
  | 'destination'
  | 'article'
  | 'pages'
  | 'category'
  | 'image'
  | 'assistant'
  | 'inbox'
  | 'claims'
  | 'menu'
  | 'template'
  | 'redirect'
  | 'site'
  | 'users'
  | 'area'
  | 'settings'
  | 'key'
  | 'activity'
  | 'improve'
  | 'logout'
  | 'other'

export type NavItem = { id: string; label: string; href: string; icon: IconName }
export type NavGroup = { id: string; label?: string; items: NavItem[] }
type Entity = { slug: string; label: string }

export type MenuInput = {
  text: ReturnType<typeof messagesFor>
  isAdmin: boolean
  /** Gestiona claves de la API: todas o las suyas. */
  usesApi: boolean
  /** Sitio activo; sin él, no hay un menú o un pie concretos que editar. */
  site: number | null
  /** Colecciones y ajustes que esta cuenta puede ver, con su nombre. */
  collections: Entity[]
  globals: Entity[]
}

/**
 * Menú del panel, ordenado por lo que la persona viene a hacer y no por cómo se guardan los datos.
 * Solo incluye lo que la cuenta puede ver; una colección nueva que nadie haya colocado aquí
 * aparece en Administración, para que nada quede inaccesible.
 */
export function buildMenu({ text, isAdmin, usesApi, site, collections, globals }: MenuInput): NavGroup[] {
  const placed = new Set<string>()
  const collection = (slug: string, icon: IconName, label?: string): NavItem[] => {
    placed.add(slug)
    const entity = collections.find(item => item.slug === slug)
    return entity ? [{ id: slug, label: label ?? entity.label, href: `/admin/collections/${slug}`, icon }] : []
  }
  const canSeeSites = collections.some(item => item.slug === 'sites')

  const groups: NavGroup[] = [
    {
      id: 'home',
      items: [
        { id: 'home', label: text.home, href: '/admin', icon: 'home' },
        ...(site ? [{ id: 'results', label: text.results, href: '/admin/seo', icon: 'results' as const }] : []),
      ],
    },
    {
      id: 'content',
      label: text.navContent,
      items: [
        ...collection('pages', 'pages'),
        ...(collections.some(item => item.slug === 'pages')
          ? [{ id: 'improve', label: text.improve, href: '/admin/mejorar-seo', icon: 'improve' as const }]
          : []),
        ...collection('categories', 'category'),
        ...collection('media', 'image'),
      ],
    },
    {
      id: 'customers',
      label: text.navCustomers,
      items: isAdmin
        ? [
            { id: 'inquiries', label: text.inquiries, href: '/admin/consultas', icon: 'inbox' },
            { id: 'claims', label: text.claims, href: '/admin/reclamaciones', icon: 'claims' },
          ]
        : [],
    },
    {
      id: 'website',
      label: text.navWebsite,
      items: [
        ...(site && canSeeSites
          ? [
              {
                id: 'site-settings',
                label: text.siteSettings,
                href: `/admin/collections/sites/${site}`,
                icon: 'menu' as const,
              },
            ]
          : []),
        ...collection('templates', 'template'),
        ...collection('redirects', 'redirect'),
      ],
    },
    {
      id: 'administration',
      label: text.navAdministration,
      items: [
        // El editor llega a su sitio por «Menú, pie y contacto»; la lista de sitios es del administrador.
        ...(isAdmin || !site ? collection('sites', 'site') : []),
        ...collection('areas', 'area'),
        // Un jefe de área solo ve a las personas de la suya.
        ...collection('users', 'users', isAdmin ? undefined : text.team),
        ...(usesApi
          ? [
              { id: 'keys', label: text.keys, href: '/admin/claves-api', icon: 'key' as const },
              { id: 'uses', label: text.uses, href: '/admin/uso-api', icon: 'activity' as const },
            ]
          : []),
        ...globals.map(({ slug, label }): NavItem => ({
          id: `global-${slug}`,
          label,
          href: `/admin/globals/${slug}`,
          icon: 'settings',
        })),
      ],
    },
  ]
  placed.add('sites')
  groups[groups.length - 1].items.push(
    ...collections
      .filter(({ slug }) => !placed.has(slug))
      .map(({ slug, label }): NavItem => ({
        id: slug,
        label,
        href: `/admin/collections/${slug}`,
        icon: 'other' as const,
      })),
  )
  return groups.filter(group => group.items.length)
}

/** La entrada del menú donde está la persona: la más concreta que coincide con la dirección. */
export function activeItem(groups: readonly NavGroup[], pathname: string): string | null {
  let best: NavItem | null = null
  for (const item of groups.flatMap(group => group.items)) {
    const inside = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(`${item.href}/`))
    if (inside && (!best || item.href.length > best.href.length)) best = item
  }
  return best?.id ?? null
}
