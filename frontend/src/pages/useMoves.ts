/** Status changes made on the board, and how they combine with the rows the board has loaded. */

import { useCallback, useState } from 'react'
import { ApiError, getApplication, setApplicationStatus } from '../api'
import { STATUS_INFO, type Application, type Status } from '../types'

/** Saves in flight, by application id, in the order they were made. One per card. */
type Pending = ReadonlyMap<number, Status>

/** The newest version the server has returned for a record, or null once it has none. */
type Confirmed = ReadonlyMap<string, Application | null>

/** An id can be used again after a delete, so the creation time is part of the key. */
const recordKey = (application: Application) => `${application.id} ${application.created_at}`

const updated = (application: Application) => Date.parse(application.updated_at)

/**
 * The cards to show. A list requested before a save can arrive after it, so of two versions of a
 * record the later update wins. A card being saved shows where it is going.
 */
function placeCards(loaded: Application[], pending: Pending, confirmed: Confirmed): Application[] {
  const cards = loaded.flatMap((row) => {
    const known = confirmed.get(recordKey(row))
    if (known === null) return []
    const newest = known && updated(known) >= updated(row) ? known : row
    const target = pending.get(row.id)
    return [target ? { ...newest, status: target } : newest]
  })
  // A card just moved goes to the top of its column, where it can be seen. It stays there when the
  // server stamps it as the latest update.
  const moved = [...pending.keys()]
  return cards.sort(
    (a, b) => moved.indexOf(b.id) - moved.indexOf(a.id) || updated(b) - updated(a) || b.id - a.id,
  )
}

/**
 * Lives above the routes, so a save that fails after the user has left the board still rolls back
 * and says so when they return.
 */
export function useMoves() {
  const [pending, setPending] = useState<Pending>(new Map())
  const [confirmed, setConfirmed] = useState<Confirmed>(new Map())
  const [notice, setNotice] = useState('')
  const [failure, setFailure] = useState('')

  function move(card: Application, to: Status) {
    // A second save for the same card could reach the server before the first.
    if (pending.has(card.id) || card.status === to) return
    setNotice('')
    setFailure('')
    setPending((current) => new Map(current).set(card.id, to))

    const settle = () =>
      setPending((current) => {
        const next = new Map(current)
        next.delete(card.id)
        return next
      })
    const confirm = (server: Application | null) =>
      setConfirmed((current) => {
        const known = current.get(recordKey(card))
        if (server && known && updated(known) > updated(server)) return current
        return new Map(current).set(recordKey(card), server)
      })
    const target = STATUS_INFO[to].label

    setApplicationStatus(card.id, to).then(
      (saved) => {
        confirm(saved)
        settle()
        setNotice(`Moved ${card.company} to ${target}.`)
      },
      (error: unknown) => {
        settle()
        const reason = error instanceof ApiError ? error.message : String(error)
        setFailure(`Couldn't move ${card.company} to ${target}. ${reason}`)
        // A request that failed here may still have reached the server, so ask what it has. If it
        // can't say either, the card stays where it was.
        getApplication(card.id).then(confirm, () => {})
      },
    )
  }

  return {
    pending,
    notice,
    failure,
    move,
    cards: (loaded: Application[]) => placeCards(loaded, pending, confirmed),
    clearNotice: useCallback(() => setNotice(''), []),
    dismissFailure: () => setFailure(''),
  }
}

export type Moves = ReturnType<typeof useMoves>
