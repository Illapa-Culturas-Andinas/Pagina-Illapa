import type { ServerProps } from 'payload'
import { visibleNavigation } from './navigation/authority'
import { SidebarNav } from './navigation/SidebarNav'
import { visibleTree } from './navigation/tree'

/** ADR-007 §2.1 · TER-43: navegación jerárquica del panel, derivada del árbol único
 * (`navigation/tree.ts`) y de la autoridad calculada en servidor. */
export async function ModuleLinks({ payload, user }: ServerProps) {
  const modules = visibleTree(await visibleNavigation({ payload, user }))
  return modules.length ? <SidebarNav modules={modules} /> : null
}
