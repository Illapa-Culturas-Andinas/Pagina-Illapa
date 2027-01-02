import type { AdminViewServerProps, Where } from 'payload'
import { livePaths } from '../../collections/pages/links'
import { idOf } from '../../shared/access'
import { activeSite } from '../../shared/activeSite'
import { apiPublicUrl } from '../../shared/platform'
import { ListLink } from '../shared/ListLink'
import { panelSession, PanelView } from '../shared/PanelView'
import { ImproveList, type ImproveRow } from './ImproveList'
import { linkedPaths, twins } from './links'
import { issues, issuesOf, kindOf, pageKinds, searchTexts, type Issue } from './review'
import { seoTexts } from './texts'

const perPage = 25
const url = (query: { tipo?: string; falta?: string; hoja?: number }) => {
  const params = new URLSearchParams(
    Object.entries(query).flatMap(([name, value]) => (value ? [[name, String(value)]] : [])),
  ).toString()
  return `/admin/mejorar-seo${params ? `?${params}` : ''}`
}

/** Los primeros, para que la lista se lea de un vistazo. */
const brief = (names: string[]) => names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : '')

/** «Páginas por mejorar»: lo que les falta a las páginas de quien mira, para resolverlo de varias en varias. */
export async function ImproveView(props: AdminViewServerProps) {
  const { req, language, text: panel } = panelSession(props)
  const text = seoTexts(language)
  const asked = (name: string) => String(props.searchParams?.[name] ?? '')
  const kind = pageKinds.find(item => item === asked('tipo'))
  const issue = issues.find(item => item === asked('falta'))

  const site = activeSite(req)
  const where: Where = site ? { site: { equals: site } } : {}
  const mine = { req, user: req.user, overrideAccess: false, depth: 0, pagination: false } as const
  const [{ docs: pages }, { docs: sites }, { docs: templates }, live] = await Promise.all([
    req.payload.find({
      ...mine,
      collection: 'pages',
      draft: true,
      sort: '-updatedAt',
      where,
      select: {
        title: true,
        path: true,
        template: true,
        site: true,
        excerpt: true,
        seo: true,
        _status: true,
        components: true,
      },
    }),
    req.payload.find({ ...mine, collection: 'sites', select: { name: true, locale: true, url: true } }),
    req.payload.find({ ...mine, collection: 'templates', select: { key: true, slots: true } }),
    livePaths(req, where),
  ])
  const templateOf = new Map(templates.map(item => [item.id, item]))
  const siteOf = new Map(sites.map(item => [item.id, item]))

  // Cada sitio se compara consigo mismo: el mismo título en dos mercados no se pisa.
  const same = new Map(
    sites.flatMap(({ id }) => [...twins(pages.filter(page => page.title && idOf(page.site) === id))]),
  )
  const all = pages.flatMap(page => {
    const template = templateOf.get(idOf(page.template) ?? 0)
    const pageKind = kindOf(template?.key, page.path)
    const siteId = idOf(page.site) ?? 0
    const links = linkedPaths(page.components, siteOf.get(siteId)?.url ?? '').filter(path => path !== page.path)
    const broken = links.filter(path => !live.get(siteId)?.has(path))
    const { repeated, rivals } = same.get(page.id) ?? { repeated: [], rivals: [] }
    const around = {
      repeated: repeated.length > 0,
      rival: rivals.length > 0,
      links: links.length,
      broken: broken.length,
    }
    const missing = page.title ? issuesOf(page, pageKind, around) : []
    const names = (others: typeof pages) => brief(others.map(other => `«${other.title}»`))
    const { title, description } = searchTexts(page)
    const say: Record<Issue, () => string> = {
      title: () => text.details.title(title.length),
      description: () => text.details.description(description.length),
      repeated: () => text.details.repeated(names(repeated)),
      rival: () => text.details.rival(names(rivals)),
      faq: text.details.faq,
      links: text.details.links,
      broken: () => text.details.broken(brief(broken)),
    }
    return missing.length ? [{ page, template, kind: pageKind, missing, say }] : []
  })
  const ofKind = all.filter(item => !kind || item.kind === kind)
  const shown = ofKind.filter(item => !issue || item.missing.includes(issue))
  const last = Math.max(1, Math.ceil(shown.length / perPage))
  const sheet = Math.min(last, Math.max(1, Math.trunc(Number(asked('hoja'))) || 1))
  const from = (sheet - 1) * perPage

  const rows = shown.slice(from, from + perPage).map(({ page, template, missing, say }): ImproveRow => {
    const owner = siteOf.get(idOf(page.site) ?? 0)
    return {
      id: page.id,
      title: page.title,
      path: page.path ?? '',
      site: !site && sites.length > 1 ? (owner?.name ?? '') : '',
      language: owner?.locale ?? 'es',
      missing: missing.map(issue => say[issue]()),
      // Solo se publica de un clic lo que no tiene otros cambios a medias.
      clean: page._status === 'published',
      fixedBlocks: Boolean(template?.slots?.length),
    }
  })
  const filter = (key: string, label: string, count: number, active: boolean, href: string) => (
    <ListLink key={key} href={href} aria-current={active || undefined}>
      {label} ({count})
    </ListLink>
  )
  return (
    <PanelView view={props} className="cms-inquiries cms-improve" title={panel.improve}>
      <p className="cms-inquiries__lead">{text.lead}</p>
      <nav className="cms-filters cms-filters--types" aria-label={text.filterKind}>
        {filter('all', text.kinds.all, all.length, !kind, url({ falta: issue }))}
        {pageKinds.map(item =>
          filter(
            item,
            text.kinds[item],
            all.filter(entry => entry.kind === item).length,
            item === kind,
            url({ tipo: item, falta: issue }),
          ),
        )}
      </nav>
      <nav className="cms-filters" aria-label={text.filterIssue}>
        {filter('any', text.anyIssue, ofKind.length, !issue, url({ tipo: kind }))}
        {issues.map(item =>
          filter(
            item,
            text.issues[item],
            ofKind.filter(entry => entry.missing.includes(item)).length,
            item === issue,
            url({ tipo: kind, falta: item }),
          ),
        )}
      </nav>
      {/* Al cambiar de filtro o de hoja, lo marcado y las propuestas de antes ya no valen. */}
      <ImproveList key={url({ tipo: kind, falta: issue, hoja: sheet })} rows={rows} apiUrl={apiPublicUrl()} />
      {last > 1 && (
        <nav className="cms-filters" aria-label={text.pages(from + 1, from + rows.length, shown.length)}>
          {sheet > 1 && <ListLink href={url({ tipo: kind, falta: issue, hoja: sheet - 1 })}>{text.previous}</ListLink>}
          <span>{text.pages(from + 1, from + rows.length, shown.length)}</span>
          {sheet < last && <ListLink href={url({ tipo: kind, falta: issue, hoja: sheet + 1 })}>{text.next}</ListLink>}
        </nav>
      )}
    </PanelView>
  )
}
