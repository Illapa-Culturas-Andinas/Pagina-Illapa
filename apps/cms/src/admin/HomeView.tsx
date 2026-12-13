import type { AdminViewServerProps } from 'payload'
import { visibleNavigation } from './navigation/authority'
import { ModuleIndex } from './navigation/ModuleIndex'
import { visibleTree } from './navigation/tree'

export async function HomeView({ initPageResult: { req } }: AdminViewServerProps) {
  const modules = visibleTree(await visibleNavigation({ payload: req.payload, user: req.user, req }))
  return <main className="illapa-settings">
    <header><h1>Inicio</h1></header>
    {modules.length ? <nav aria-label="Módulos">{modules.map(module => <ModuleIndex key={module.key} module={module} />)}</nav>
      : <p role="status">Su cuenta no tiene módulos administrativos asignados. Solicite acceso a un administrador global.</p>}
  </main>
}
