import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'heading' }>
}

const headingTags = {
  2: 'h2',
  3: 'h3',
  4: 'h4',
  5: 'h5',
  6: 'h6',
} as const

export function HeadingBlock({ component }: Props) {
  const Tag = headingTags[component.level]
  return <Tag className={styles.heading}>{component.text}</Tag>
}
