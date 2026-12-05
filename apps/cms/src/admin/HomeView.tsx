import type { AdminViewServerProps } from 'payload'
import { modulesFor } from './ModuleLinks'

export async function HomeView({ initPageResult: { req } }: AdminViewServerProps) {
  const modules = await modulesFor(req)
  return <main className="illapa-settings">
    <header><h1>Inicio</h1></header>
    <nav aria-label="Módulos" className="illapa-settings__group">
      <ul>{modules.map(entry => <li key={entry.href}><a href={entry.href}>{entry.title}</a></li>)}</ul>
    </nav>
  </main>
}
