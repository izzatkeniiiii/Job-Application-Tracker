import { useRef, useState } from 'react'
import { ApiError, deleteApplication } from '../api'
import type { Application } from '../types'
import { Modal } from './Modal'

interface Props {
  application: Application
  onCancel: () => void
  onDeleted: () => void
}

export function DeleteDialog({ application, onCancel, onDeleted }: Props) {
  const [error, setError] = useState<string>()
  const [deleting, setDeleting] = useState(false)
  const inFlight = useRef(false)

  async function confirm() {
    if (inFlight.current) return
    inFlight.current = true
    setDeleting(true)
    setError(undefined)
    try {
      await deleteApplication(application.id)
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
    <Modal title="Delete application?" busy={deleting} onClose={onCancel}>
      <p>
        <strong>{application.role}</strong> at <strong>{application.company}</strong> will be removed
        along with its status history and interviews. This cannot be undone.
      </p>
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
