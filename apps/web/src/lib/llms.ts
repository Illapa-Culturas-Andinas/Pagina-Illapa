import type { Link, PublicSite } from '@platform/contracts/content'
import { messagesFor } from './messages/index.ts'

const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim()
const label = (value: string) => oneLine(value).replace(/[[\]]/g, '')

/**
 * `llms.txt`: el sitio resumido para los asistentes de IA, con las páginas que el equipo ha puesto
 * en el menú y en el pie. Formato de https://llmstxt.org.
 */
export function llmsText(site: PublicSite): string {
  const base = site.markets.find(market => market.siteId === site.siteId)?.url.replace(/\/+$/, '') ?? ''
  const text = messagesFor(site.locale)
  const seen = new Set<string>()
  const list = (links: readonly Link[]) =>
    links.flatMap(link => {
      const url = link.url.startsWith('/') && !link.url.startsWith('//') ? base + link.url : link.url
      if (!/^https?:\/\//.test(url) || url.includes('#') || seen.has(url)) return []
      seen.add(url)
      return [`- [${label(link.label)}](${url})`]
    })
  const sections: [string, string[]][] = [
    ...site.menu.map((item): [string, string[]] => [item.label, list([item, ...item.children])]),
    ...site.footer.columns.map((column): [string, string[]] => [column.title, list(column.links)]),
    [
      text.language,
      list(site.markets.filter(market => market.siteId !== site.siteId).map(({ name, url }) => ({ label: name, url }))),
    ],
  ]
  const { email, phone, address } = site.contact
  const contact = [email, phone, address].flatMap(value => (value ? [`- ${oneLine(value)}`] : []))
  const summary = site.tagline ?? site.footer.about
  return [
    `# ${oneLine(site.name)}`,
    ...(summary ? [`> ${oneLine(summary)}`] : []),
    ...(site.tagline && site.footer.about ? [oneLine(site.footer.about)] : []),
    ...[...sections, [text.contact, contact] as const].flatMap(([title, lines]) =>
      lines.length ? [`## ${oneLine(title)}\n\n${lines.join('\n')}`] : [],
    ),
  ]
    .join('\n\n')
    .concat('\n')
}
