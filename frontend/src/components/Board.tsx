import { useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { STATUS_INFO, STATUSES, type Application, type Status } from '../types'
import { BoardCard, CARD_TYPE } from './BoardCard'
import './Board.css'

interface Props {
  applications: Application[]
  /** Holds the ids of the cards being saved. */
  saving: ReadonlyMap<number, Status>
  onMove: (application: Application, to: Status) => void
}

const columnAt = (target: EventTarget) =>
  (target as Element).closest<HTMLElement>('[data-status]')

export function Board({ applications, saving, onMove }: Props) {
  const [dragged, setDragged] = useState<Application | null>(null)
  const [over, setOver] = useState<Status | null>(null)
  const board = useRef<HTMLDivElement>(null)
  /** The card moved from its menu, whose button keeps the focus wherever the card goes. */
  const follow = useRef<number | null>(null)

  // Moving a card to another column, or back again, takes the focused button out of the page.
  useLayoutEffect(() => {
    const id = follow.current
    if (id === null) return
    if (!saving.has(id)) follow.current = null
    if (document.activeElement !== document.body) return
    board.current?.querySelector<HTMLElement>(`[data-card="${id}"] [aria-haspopup]`)?.focus()
  })

  function endDrag() {
    setDragged(null)
    setOver(null)
  }

  function onDragOver(event: DragEvent) {
    // Cancelled for every drag, or the browser would open a file or link dropped here.
    event.preventDefault()
    const status = columnAt(event.target)?.dataset.status as Status | undefined
    const accepts =
      event.dataTransfer.types.includes(CARD_TYPE) && !!status && status !== dragged?.status
    event.dataTransfer.dropEffect = accepts ? 'move' : 'none'
    setOver(accepts ? status : null)
  }

  function onDrop(event: DragEvent) {
    event.preventDefault()
    // Also ends the drag: the card's own dragend is lost once the card has left its column.
    endDrag()
    const column = columnAt(event.target)
    const id = Number(event.dataTransfer.getData(CARD_TYPE))
    const application = applications.find((each) => each.id === id)
    const status = column?.dataset.status as Status | undefined
    if (!column || !status || !application || application.status === status) return
    const list = column.querySelector('ul')
    if (list) list.scrollTop = 0
    onMove(application, status)
  }

  return (
    <div
      ref={board}
      className="board"
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null)
      }}
    >
      {STATUSES.map((status) => {
        const cards = applications.filter((each) => each.status === status)
        const headingId = `column-${status}`
        return (
          <section
            key={status}
            className="board-column"
            data-status={status}
            data-over={over === status || undefined}
            aria-labelledby={headingId}
            style={{ '--status-color': STATUS_INFO[status].color } as CSSProperties}
          >
            <h3 id={headingId}>
              {STATUS_INFO[status].label} <span className="board-count">{cards.length}</span>
            </h3>
            {cards.length === 0 ? (
              <p className="board-empty">No applications</p>
            ) : (
              <ul className="board-cards">
                {cards.map((application) => (
                  <BoardCard
                    key={application.id}
                    application={application}
                    saving={saving.has(application.id)}
                    dragged={dragged?.id === application.id}
                    onDragStart={() => setDragged(application)}
                    onDragEnd={endDrag}
                    onChoose={(to) => {
                      follow.current = application.id
                      onMove(application, to)
                    }}
                  />
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}
