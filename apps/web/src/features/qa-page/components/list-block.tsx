import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'list' }>
}

export function ListBlock({ component }: Props) {
  const ListTag = component.style === 'number' ? 'ol' : 'ul'
  return (
    <ListTag className={styles.list}>
      {component.items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ListTag>
  )
}
