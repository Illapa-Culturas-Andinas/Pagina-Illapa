import Link from 'next/link'
import type { NavSummary } from './tree'

/** Portada de módulo derivada del árbol: los mismos destinos y textos del sidebar. */
export function ModuleIndex({ module, headingLevel = 2 }: { module: NavSummary; headingLevel?: 2 | 3 }) {
  const Heading = `h${headingLevel}` as const
  const id = `modulo-${module.key}`
  return <section className="illapa-settings__group" aria-labelledby={id}>
    <Heading id={id}>{module.title}</Heading>
    <ul>{module.entries.map(entry => <li key={entry.key}>
      <Link href={entry.href} prefetch={false}>{entry.title}</Link>
      {entry.children.length > 0 && <ul>{entry.children.map(child => <li key={child.key}><Link href={child.href} prefetch={false}>{child.title}</Link></li>)}</ul>}
    </li>)}</ul>
  </section>
}
