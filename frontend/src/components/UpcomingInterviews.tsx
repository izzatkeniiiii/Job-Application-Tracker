import { Link } from 'react-router'
import { detailLink } from '../navigation'
import type { LoadState } from '../pages/useLoad'
import { KIND_LABELS, type UpcomingInterview } from '../types'
import { InterviewWhen } from './InterviewWhen'
import { OutcomeBadge } from './StatusBadge'
import './UpcomingInterviews.css'

interface Props {
  state: LoadState<UpcomingInterview[]>
  onRetry: () => void
  /** The list's query string, so the way back from an application keeps the filters. */
  listSearch: string
}

export function UpcomingInterviews({ state, onRetry, listSearch }: Props) {
  return (
    <section className="upcoming" aria-labelledby="upcoming-heading">
      <h3 id="upcoming-heading">
        Upcoming interviews <span className="upcoming-range">next 14 days</span>
      </h3>
      {state.kind === 'loading' && <p className="muted">Loading upcoming interviews…</p>}
      {/* A status, not an alert: the list below still works. */}
      {state.kind === 'error' && (
        <div className="upcoming-error error" role="status">
          <p>Could not load upcoming interviews. {state.message}</p>
          <button type="button" className="button button-small" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
      {state.kind === 'ready' &&
        (state.data.length === 0 ? (
          <p className="muted">No interviews in the next 14 days.</p>
        ) : (
          <ul aria-labelledby="upcoming-heading">
            {state.data.map((interview) => (
              <li key={interview.id}>
                <InterviewWhen scheduledAt={interview.scheduled_at} />
                <strong>{KIND_LABELS[interview.kind]}</strong>
                <p>
                  <Link
                    className="upcoming-company"
                    title={interview.company}
                    {...detailLink(interview.application_id, listSearch)}
                  >
                    {interview.company}
                  </Link>
                  <span className="upcoming-role" title={interview.role}>
                    {interview.role}
                  </span>
                </p>
                <OutcomeBadge outcome={interview.outcome} />
              </li>
            ))}
          </ul>
        ))}
    </section>
  )
}
