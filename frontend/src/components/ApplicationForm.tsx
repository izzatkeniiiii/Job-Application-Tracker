import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type HTMLAttributes,
  type ReactNode,
} from 'react'
import { ApiError, createApplication, updateApplication, type FieldErrors } from '../api'
import { STATUS_INFO, STATUSES, type Application, type ApplicationInput, type Status } from '../types'
import { Modal } from './Modal'
import './ApplicationForm.css'

/** What the inputs hold: every value is a string, and empty means not given. */
type FormValues = Record<keyof ApplicationInput, string> & { status: Status }

function toValues(application?: Application): FormValues {
  return {
    company: application?.company ?? '',
    role: application?.role ?? '',
    location: application?.location ?? '',
    job_url: application?.job_url ?? '',
    status: application?.status ?? 'wishlist',
    applied_date: application?.applied_date ?? '',
    salary_range: application?.salary_range ?? '',
    contact: application?.contact ?? '',
    notes: application?.notes ?? '',
  }
}

/** The API rejects an empty date and stores empty text as missing, so send null for both. */
function toInput(values: FormValues): ApplicationInput {
  const optional = (value: string) => value.trim() || null
  return {
    company: values.company,
    role: values.role,
    location: optional(values.location),
    job_url: optional(values.job_url),
    status: values.status,
    applied_date: optional(values.applied_date),
    salary_range: optional(values.salary_range),
    contact: optional(values.contact),
    notes: optional(values.notes),
  }
}

interface RowOptions {
  required?: boolean
  wide?: boolean
}

interface TextRowOptions extends RowOptions {
  type?: 'text' | 'url' | 'date'
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode']
  placeholder?: string
}

interface Props {
  /** The application to edit. Left out to add a new one. */
  application?: Application
  onCancel: () => void
  onSaved: (saved: Application) => void
}

export function ApplicationForm({ application, onCancel, onSaved }: Props) {
  const [values, setValues] = useState(() => toValues(application))
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState(false)
  // A ref as well as state: a second submit can arrive before the next render.
  const inFlight = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const id = useId()

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [fieldErrors])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return

    // A half-typed date reads as empty, which would silently discard it.
    const date = event.currentTarget.elements.namedItem('applied_date') as HTMLInputElement
    if (date.validity.badInput) {
      setFormError('Please fix the highlighted fields.')
      setFieldErrors({ applied_date: 'Enter a full date, or clear it.' })
      return
    }

    inFlight.current = true
    setSaving(true)
    setFormError(undefined)
    setFieldErrors({})
    try {
      const input = toInput(values)
      const request = application
        ? updateApplication(application.id, input)
        : createApplication(input)
      onSaved(await request)
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      setFormError(error.message)
      setFieldErrors(error.fieldErrors)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  /** The props that tie one input to its value, label and error message. */
  function field(name: keyof ApplicationInput) {
    const invalid = fieldErrors[name] !== undefined
    return {
      id: `${id}-${name}`,
      name,
      value: values[name],
      onChange: (event: { target: { value: string } }) => {
        const { value } = event.target
        setValues((current) => ({ ...current, [name]: value }))
      },
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? `${id}-${name}-error` : undefined,
    }
  }

  function row(
    name: keyof ApplicationInput,
    label: string,
    control: ReactNode,
    { required = false, wide = false }: RowOptions = {},
  ) {
    return (
      <div className={wide ? 'field field-wide' : 'field'}>
        <label htmlFor={`${id}-${name}`}>
          {label}
          {required && (
            <span className="required" aria-hidden="true">
              {' '}
              *
            </span>
          )}
        </label>
        {control}
        {fieldErrors[name] && (
          <p className="field-error" id={`${id}-${name}-error`}>
            {fieldErrors[name]}
          </p>
        )}
      </div>
    )
  }

  function textRow(name: keyof ApplicationInput, label: string, options: TextRowOptions = {}) {
    const { type = 'text', required, inputMode, placeholder } = options
    return row(
      name,
      label,
      <input
        {...field(name)}
        type={type}
        inputMode={inputMode}
        placeholder={placeholder}
        aria-required={required || undefined}
        autoComplete="off"
      />,
      options,
    )
  }

  return (
    <Modal
      title={application ? `Edit ${application.company}` : 'Add application'}
      busy={saving}
      onClose={onCancel}
    >
      {/* noValidate: the API's messages are shown under the fields instead of browser bubbles. */}
      <form ref={form} className="application-form" onSubmit={submit} noValidate>
        {textRow('company', 'Company', { required: true })}
        {textRow('role', 'Role', { required: true })}
        {row(
          'status',
          'Status',
          <select {...field('status')}>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_INFO[status].label}
              </option>
            ))}
          </select>,
        )}
        {textRow('applied_date', 'Applied date', { type: 'date' })}
        {textRow('location', 'Location')}
        {textRow('salary_range', 'Salary range', { placeholder: 'e.g. 80-95k' })}
        {textRow('job_url', 'Job URL', { type: 'url', inputMode: 'url', placeholder: 'https://' })}
        {textRow('contact', 'Contact')}
        {row('notes', 'Notes', <textarea {...field('notes')} rows={3} />, { wide: true })}

        <p className="form-hint field-wide">
          <span aria-hidden="true">* Required. </span>An application moved to Applied with no date
          gets today's.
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
