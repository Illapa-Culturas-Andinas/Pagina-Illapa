import type { Messages } from '../../../lib/messages'
import { Icon } from '../../ui/icon'
import './tour-facts.css'

/** Lugares por los que pasa el tour, en una línea. */
export function TourRoute({ route, text }: { route: string; text: Messages }) {
  return (
    <p className="tour-route">
      <Icon name="pin" />
      <span>
        <strong>{text.route}:</strong> {route}
      </span>
    </p>
  )
}
