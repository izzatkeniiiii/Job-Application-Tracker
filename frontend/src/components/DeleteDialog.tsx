import { useRef, useState, type ReactNode } from 'react'
import { ApiError } from '../api'
import { Modal } from './Modal'

interface Props {
  title: string
  /** A sentence or two naming what will be removed. */
  children: ReactNode
  remove: () => Promise<void>
  onCancel: () => void
  onDeleted: () => void
}

export function DeleteDialog({ title, children, remove, onCancel, onDeleted }: Props) {
  const [error, setError] = useState<string>()
  const [deleting, setDeleting] = useState(false)
  const inFlight = useRef(false)

  async function confirm() {
    if (inFlight.current) return
    inFlight.current = true
    setDeleting(true)
    setError(undefined)
    try {
      await remove()
      onDeleted()
    } catch (caught) {
      if (!(caught instanceof ApiError)) throw caught
      setError(caught.message)
    } finally {
      inFlight.current = false
      setDeleting(false)
    }
  }

  return (
    <Modal title={title} busy={deleting} onClose={onCancel}>
      <p>{children} This cannot be undone.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        {/* First in the dialog, so it gets focus and a stray Enter is harmless. */}
        <button type="button" className="button" onClick={onCancel} disabled={deleting}>
          Cancel
        </button>
        <button
          type="button"
          className="button button-danger"
          onClick={confirm}
          aria-disabled={deleting}
        >
          {deleting ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </Modal>
  )
}
