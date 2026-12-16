import type { MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { formatDay } from '../dates'
import { detailLink } from '../navigation'
import type { Application, Status } from '../types'
import { StatusMenu } from './StatusMenu'

/** The drag data type of a card. Text, links and files do not carry it. */
export const CARD_TYPE = 'application/x-job-card'

interface Props {
  application: Application
  saving: boolean
  dragged: boolean
  onDragStart: () => void
  onDragEnd: () => void
  onChoose: (status: Status) => void
}

export function BoardCard({ application, saving, dragged, onDragStart, onDragEnd, onChoose }: Props) {
  const navigate = useNavigate()
  const { search } = useLocation()
  const { id, company, role, status, applied_date } = application
  const link = detailLink(id, search, '/board')

  /** A click elsewhere on the card opens it. The company link covers keyboard and new tab. */
  function open(event: MouseEvent) {
    if ((event.target as Element).closest('a, button, .status-menu')) return
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    navigate(link.to, { state: link.state })
  }

  return (
    <li
      className="board-card"
      data-card={id}
      data-dragged={dragged || undefined}
      draggable={!saving}
      onDragStart={(event) => {
        event.dataTransfer.setData(CARD_TYPE, String(id))
        event.dataTransfer.effectAllowed = 'move'
        onDragStart()
      }}
      onDragEnd={onDragEnd}
      onClick={open}
    >
      {/* Not draggable itself, so a drag that starts on the name takes the card, not a URL. */}
      <Link className="board-company" {...link} draggable={false} title={company}>
        {company}
      </Link>
      <p className="board-role" title={role}>
        {role}
      </p>
      <p className="board-date">
        {applied_date ? (
          <>
            Applied <time dateTime={applied_date}>{formatDay(applied_date)}</time>
          </>
        ) : (
          'No applied date'
        )}
      </p>
      <div className="board-card-actions">
        <StatusMenu
          subject={`${role} at ${company}`}
          current={status}
          disabled={saving}
          onChoose={onChoose}
        />
        {saving && <p className="board-saving">Saving…</p>}
      </div>
    </li>
  )
}
