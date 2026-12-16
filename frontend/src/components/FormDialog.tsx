import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import type { FieldErrors } from '../api'
import { Modal } from './Modal'
import './FormDialog.css'

interface Props {
  title: string
  submit: (event: FormEvent<HTMLFormElement>) => void
  saving: boolean
  fieldErrors: FieldErrors
  formError?: string
  onCancel: () => void
  /** Said after the note about required fields. */
  hint?: string
  /** The field rows. */
  children: ReactNode
}

/** A record's form in a modal. Its state comes from useRecordForm. */
export function FormDialog({
  title,
  submit,
  saving,
  fieldErrors,
  formError,
  onCancel,
  hint,
  children,
}: Props) {
  const form = useRef<HTMLFormElement>(null)

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [fieldErrors])

  return (
    <Modal title={title} busy={saving} onClose={onCancel}>
      {/* noValidate: the messages are shown under the fields instead of browser bubbles. */}
      <form ref={form} className="record-form" onSubmit={submit} noValidate>
        {children}
        <p className="form-hint field-wide">
          <span aria-hidden="true">* Required. </span>
          {hint}
        </p>
        {formError && (
          <p className="error field-wide" role="alert">
            {formError}
          </p>
        )}
        <div className="modal-actions field-wide">
          <button type="button" className="button" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          {/* aria-disabled, not disabled, so the button keeps focus while saving. */}
          <button type="submit" className="button button-primary" aria-disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
