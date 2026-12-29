'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ComponentProps } from 'react'

/**
 * Enlace a una pantalla del panel. Al volver de una lista filtrada a esa misma lista sin filtro,
 * Payload conserva el filtro anterior en la dirección; ahí se carga la página entera, que lo quita.
 */
export function ListLink({ href, ...props }: Omit<ComponentProps<'a'>, 'href'> & { href: string }) {
  return usePathname() === href ? <a href={href} {...props} /> : <Link href={href} prefetch={false} {...props} />
}
