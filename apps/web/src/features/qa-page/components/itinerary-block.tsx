import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import { formatDayLabel, type QaRenderContext } from '../qa-helpers'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'itinerary' }>
  context: QaRenderContext
}

export function ItineraryBlock({ component, context }: Props) {
  return (
    <ol className={styles.itinerary}>
      {component.stages.map((stage, index) => (
        <li key={`${stage.day}-${index}`} className={styles.itineraryStage}>
          <span className={styles.itineraryDay}>{formatDayLabel(context.locale, stage.day)}</span>
          <strong className={styles.itineraryTitle}>{stage.title}</strong>
          <p>{stage.description}</p>
        </li>
      ))}
    </ol>
  )
}
