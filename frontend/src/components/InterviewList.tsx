import type { Ref } from 'react'
import { formatWallClock, isStillAhead } from '../dates'
import { KIND_LABELS, type Interview } from '../types'
import { InterviewWhen } from './InterviewWhen'
import { OutcomeBadge } from './StatusBadge'
import './InterviewList.css'

interface Props {
  /** Soonest first. */
  interviews: Interview[]
  addButtonRef: Ref<HTMLButtonElement>
  onAdd: () => void
  onEdit: (interview: Interview) => void
  onDelete: (interview: Interview) => void
}

export function InterviewList({ interviews, addButtonRef, onAdd, onEdit, onDelete }: Props) {
  const ahead = (interview: Interview) => isStillAhead(interview.scheduled_at)
  const groups = [
    { key: 'upcoming', label: 'Upcoming', items: interviews.filter(ahead) },
    { key: 'past', label: 'Past', items: interviews.filter((i) => !ahead(i)) },
  ]

  return (
    <section className="card" aria-labelledby="interviews-heading">
      <div className="interviews-heading">
        <h3 id="interviews-heading">Interviews</h3>
        <button ref={addButtonRef} type="button" className="button button-small" onClick={onAdd}>
          Add interview
        </button>
      </div>
      {interviews.length === 0 && (
        <p className="interviews-empty muted">
          No interviews yet. Add one to keep its date, type and your notes here.
        </p>
      )}
      {groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <div key={group.key} className={`interview-group interview-group-${group.key}`}>
            <h4 id={`interviews-${group.key}`}>{group.label}</h4>
            <ul aria-labelledby={`interviews-${group.key}`}>
              {group.items.map((interview) => (
                <Item key={interview.id} interview={interview} onEdit={onEdit} onDelete={onDelete} />
              ))}
            </ul>
          </div>
        ))}
    </section>
  )
}

function Item({
  interview,
  onEdit,
  onDelete,
}: {
  interview: Interview
  onEdit: Props['onEdit']
  onDelete: Props['onDelete']
}) {
  const kind = KIND_LABELS[interview.kind]
  const { day, time } = formatWallClock(interview.scheduled_at)
  // Tells one interview's buttons from another's when they are read out on their own.
  const name = (
    <span className="visually-hidden">
      {kind} interview on {day} at {time}
    </span>
  )

  return (
    <li className="interview">
      <InterviewWhen scheduledAt={interview.scheduled_at} />
      <div className="interview-body">
        <p className="interview-title">
          <strong>{kind}</strong> <OutcomeBadge outcome={interview.outcome} />
        </p>
        {interview.interviewer && <p>With {interview.interviewer}</p>}
        {interview.notes && <p className="interview-notes">{interview.notes}</p>}
        <div className="interview-actions">
          <button type="button" className="button button-small" onClick={() => onEdit(interview)}>
            Edit {name}
          </button>
          <button
            type="button"
            className="button button-small button-danger-quiet"
            onClick={() => onDelete(interview)}
          >
            Delete {name}
          </button>
        </div>
      </div>
    </li>
  )
}
