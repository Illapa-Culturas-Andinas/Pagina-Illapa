
import Link from 'next/link'
import type { ReactNode } from 'react'
import type { QaRenderContext } from '../qa-helpers'

export function InternalLink({ pathname, context, children, className }: {
  pathname: string
  context: QaRenderContext
  children: ReactNode
  className?: string
}) {
  const href = context.href(pathname)
  return href ? <Link href={href} className={className}>{children}</Link> : <span>{children}</span>
}
