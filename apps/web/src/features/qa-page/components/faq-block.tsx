import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'faq' }>
}

export function FaqBlock({ component }: Props) {
  return (
    <section className={styles.faqList}>
      {component.items.map((item, index) => (
        <details key={index} className={styles.faqItem}>
          <summary>{item.question}</summary>
          <p>{item.answer}</p>
        </details>
      ))}
    </section>
  )
}
