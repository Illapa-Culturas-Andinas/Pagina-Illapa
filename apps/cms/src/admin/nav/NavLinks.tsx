'use client'
import { useNav, useWindowInfo } from '@payloadcms/ui'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'
import { ListLink } from '../shared/ListLink'
import { Icon } from './Icon'
import { activeItem, type NavGroup } from './menu'

const closedKey = 'cms-nav-closed'

/**
 * Payload cierra el menú al cargar en pantallas de hasta 1440 px, es decir, en casi cualquier
 * portátil. Aquí queda abierto mientras cabe junto al contenido, salvo que la persona lo cierre.
 */
function useOpenOnLaptops() {
  const { hydrated, navOpen, setNavOpen } = useNav()
  const { l: upToLaptop, m: upToTablet } = useWindowInfo().breakpoints ?? {}
  const laptop = Boolean(upToLaptop) && !upToTablet

  useEffect(() => {
    if (!hydrated || !laptop || localStorage.getItem(closedKey)) return
    // Después de los efectos de Payload, que son los que lo cierran.
    const timer = setTimeout(() => setNavOpen(true), 0)
    return () => clearTimeout(timer)
  }, [hydrated, laptop, setNavOpen])

  useEffect(() => {
    if (!laptop) return
    const remember = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.nav-toggler')) return
      if (navOpen) localStorage.setItem(closedKey, '1')
      else localStorage.removeItem(closedKey)
    }
    document.addEventListener('click', remember, true)
    return () => document.removeEventListener('click', remember, true)
  }, [laptop, navOpen])
}

export function NavLinks({ groups }: { groups: NavGroup[] }) {
  useOpenOnLaptops()
  const current = activeItem(groups, usePathname() ?? '', useSearchParams() ?? new URLSearchParams())
  return groups.map(group => (
    <div className="cms-nav" key={group.id}>
      {group.label && <h2 id={`cms-nav-${group.id}`}>{group.label}</h2>}
      <ul aria-labelledby={group.label ? `cms-nav-${group.id}` : undefined}>
        {group.items.map(item => (
          <li key={item.id}>
            <ListLink id={`nav-${item.id}`} href={item.href} aria-current={item.id === current ? 'page' : undefined}>
              <Icon name={item.icon} />
              {item.label}
            </ListLink>
          </li>
        ))}
      </ul>
    </div>
  ))
}
