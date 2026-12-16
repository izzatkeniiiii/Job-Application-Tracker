import { formatInstant } from '../dates'
import type { StatusEvent } from '../types'
import { StatusBadge } from './StatusBadge'
import './Timeline.css'

/** The events in the order given, which the API sends oldest first. */
export function Timeline({ events }: { events: StatusEvent[] }) {
  return (
    <ol className="timeline">
      {events.map((event) => (
        <li key={event.id}>
          <p>
            {event.from_status === null ? (
              <>
                Added as <StatusBadge status={event.to_status} />
              </>
            ) : (
              <>
                Moved from <StatusBadge status={event.from_status} /> to{' '}
                <StatusBadge status={event.to_status} />
              </>
            )}
          </p>
          <time dateTime={event.changed_at}>{formatInstant(event.changed_at)}</time>
        </li>
      ))}
    </ol>
  )
}
