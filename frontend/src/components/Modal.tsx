import { useEffect, useId, useRef, type ReactNode } from 'react'
import './Modal.css'

interface Props {
  title: string
  /** While true, Escape does not close the dialog. */
  busy: boolean
  onClose: () => void
  children: ReactNode
}

/** A native modal dialog, open for as long as it is mounted. */
export function Modal({ title, busy, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current!
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      // React has already removed the dialog, so the browser cannot restore focus itself.
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      onClose={() => {
        // Browsers close on a second Escape even when the first was cancelled.
        const dialog = ref.current
        if (!dialog || dialog.open) return
        if (busy) dialog.showModal()
        else onClose()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  )
}
