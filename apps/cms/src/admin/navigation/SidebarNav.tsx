'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { locate, type NavSummary } from './tree'
import { useLocationKey } from './NavigationProvider'

/** TER-43: módulos desplegables con submódulos indentados. Los módulos son botones
 * con `aria-expanded`; los submódulos son enlaces con `aria-current="page"`. El
 * módulo activo se despliega al cargar, al recargar y al entrar en él. */
export function SidebarNav({ modules }: { modules: NavSummary[] }) {
  const location = useLocationKey()
  const found = useMemo(() => locate(new URL(location, 'http://illapa.invalid')), [location])
  const activeModule = found?.module.key ?? null
  const activeEntry = found?.ancestors[0]?.key ?? found?.entry?.key ?? null
  const activeChild = found?.ancestors.length ? found.entry?.key ?? null : null
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(activeModule ? [activeModule] : []))
  const [opened, setOpened] = useState(activeModule)
  if (opened !== activeModule) {
    // Entrar en otro módulo lo despliega sin contraer los que la persona abrió.
    setOpened(activeModule)
    if (activeModule && !expanded.has(activeModule)) setExpanded(new Set([...expanded, activeModule]))
  }
  const toggle = (key: string) => setExpanded(current => {
    const next = new Set(current)
    if (!next.delete(key)) next.add(key)
    return next
  })
  const render = (module: NavSummary) => {
    const open = expanded.has(module.key)
    const id = `illapa-module-${module.key}`
    return <li key={module.key} className="illapa-modules__module" data-active={module.key === activeModule || undefined}>
      <button type="button" className="nav__link illapa-modules__toggle" aria-expanded={open} aria-controls={id}
        aria-current={module.key === activeModule ? 'true' : undefined} onClick={() => toggle(module.key)}>
        <span className="illapa-modules__title">{module.title}</span><span className="illapa-modules__chevron" aria-hidden="true" />
      </button>
      <ul id={id} className="illapa-modules__entries" hidden={!open}>
        {module.entries.map(entry => <li key={entry.key}>
          <Link className="nav__link illapa-modules__link" href={entry.href} prefetch={false}
            aria-current={entry.key === activeEntry && !activeChild ? 'page' : undefined}
            data-within={entry.key === activeEntry && activeChild ? true : undefined}>{entry.title}</Link>
          {entry.children.length > 0 && <ul className="illapa-modules__children">
            {entry.children.map(child => <li key={child.key}>
              <Link className="nav__link illapa-modules__link" href={child.href} prefetch={false}
                aria-current={child.key === activeChild ? 'page' : undefined}>{child.title}</Link>
            </li>)}
          </ul>}
        </li>)}
      </ul>
    </li>
  }
  const primary = modules.filter(module => !module.secondary), secondary = modules.filter(module => module.secondary)
  return <nav className="illapa-modules" aria-label="Módulos principales">
    <ul className="illapa-modules__list">{primary.map(render)}</ul>
    {secondary.length > 0 && <ul className="illapa-modules__list illapa-modules__secondary">{secondary.map(render)}</ul>}
  </nav>
}
