import type { ReactNode } from 'react'
import type { HomeVariant } from '../../sites/types'

type Props = {
  title: string
  description: string
  notice?: string
  variant: HomeVariant
  children?: ReactNode
}

/** Common template with approved layout variants, never one copy per market. */
export function HomeTemplate({ title, description, notice, variant, children }: Props) {
  const className = variant === 'editorial'
    ? 'home-template home-template--editorial'
    : 'home-template home-template--standard'
  return (
    <main className={className}>
      <h1>{title}</h1>
      <p>{description}</p>
      {notice && <p className="notice" role="status">{notice}</p>}
      {children}
    </main>
  )
}
