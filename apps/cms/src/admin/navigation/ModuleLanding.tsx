import type { PayloadRequest } from 'payload'
import { visibleNavigation } from './authority'
import { visibleTree } from './tree'
import Link from 'next/link'

/** Portada de un módulo con portada propia (Usuarios, Configuración): lista sus
 * submódulos visibles con los mismos destinos y textos del sidebar. */
export async function ModuleLanding({ req, module, denied }: { req: PayloadRequest; module: string; denied: string }) {
  const summary = visibleTree(await visibleNavigation({ payload: req.payload, user: req.user, req })).find(item => item.key === module)
  return <main className="illapa-settings">
    <header><h1>{summary?.title ?? (module === 'usuarios' ? 'Usuarios' : 'Configuración')}</h1></header>
    {summary ? <nav aria-label={`Funciones de ${summary.title}`}><ul className="illapa-settings__group">
      {summary.entries.map(entry => <li key={entry.key}><Link href={entry.href} prefetch={false}>{entry.title}</Link>
        {entry.children.length > 0 && <ul>{entry.children.map(child => <li key={child.key}><Link href={child.href} prefetch={false}>{child.title}</Link></li>)}</ul>}
      </li>)}
    </ul></nav> : <p role="alert">{denied}</p>}
  </main>
}
