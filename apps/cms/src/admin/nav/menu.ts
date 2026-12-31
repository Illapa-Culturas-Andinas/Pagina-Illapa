import type { messagesFor } from '../shared/messages.ts'
import { filterValue, pagesUrl } from '../shared/listFilter.ts'

export type IconName =
  | 'home'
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
  templates: { id: number; key?: string | null }[]
  /** Colecciones y ajustes que esta cuenta puede ver, con su nombre. */
  collections: Entity[]
  globals: Entity[]
}

/** Tipos de página con acceso directo: los que más se cargan. El resto se encuentra en «Todas las páginas». */
export const mainTemplates = [
  { key: 'tour', icon: 'tour' },
  { key: 'destination', icon: 'destination' },
  { key: 'blog', icon: 'article' },
] as const

/**
 * Menú del panel, ordenado por lo que la persona viene a hacer y no por cómo se guardan los datos.
 * Solo incluye lo que la cuenta puede ver; una colección nueva que nadie haya colocado aquí
 * aparece en Administración, para que nada quede inaccesible.
 */
export function buildMenu({ text, isAdmin, usesApi, site, templates, collections, globals }: MenuInput): NavGroup[] {
  const placed = new Set<string>()
  const collection = (slug: string, icon: IconName, label?: string): NavItem[] => {
    placed.add(slug)
    const entity = collections.find(item => item.slug === slug)
    return entity ? [{ id: slug, label: label ?? entity.label, href: `/admin/collections/${slug}`, icon }] : []
  }
  const canSeePages = collections.some(item => item.slug === 'pages')
  const canSeeSites = collections.some(item => item.slug === 'sites')

  const groups: NavGroup[] = [
    { id: 'home', items: [{ id: 'home', label: text.home, href: '/admin', icon: 'home' }] },
    {
      id: 'content',
      label: text.navContent,
      items: [
        ...mainTemplates.flatMap(({ key, icon }): NavItem[] => {
          const template = templates.find(item => item.key === key)
          return template && canSeePages
            ? [{ id: `pages-${key}`, label: text.templates[key], href: pagesUrl({ template: template.id }), icon }]
            : []
        }),
        ...collection('pages', 'pages', text.allPages),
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
export function activeItem(
  groups: readonly NavGroup[],
  pathname: string,
  params: Iterable<[string, string]>,
): string | null {
  const template = filterValue(params, 'template')
  let best: { id: string; score: number } | null = null
  for (const { id, href } of groups.flatMap(group => group.items)) {
    const [path, query] = href.split('?')
    const inside = pathname === path || (path !== '/admin' && pathname.startsWith(`${path}/`))
    if (!inside) continue
    // Un acceso con filtro (Tours) solo está activo en la lista con ese mismo filtro.
    if (query && (pathname !== path || filterValue(new URLSearchParams(query), 'template') !== template)) continue
    const score = path.length + (query ? 1 : 0)
    if (!best || score > best.score) best = { id, score }
  }
  return best?.id ?? null
}
