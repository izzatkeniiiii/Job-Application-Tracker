import { createApplication, updateApplication, type FieldErrors } from '../api'
import { STATUS_INFO, STATUSES, type Application, type ApplicationInput, type Status } from '../types'
import { FormDialog } from './FormDialog'
import { useRecordForm } from './useRecordForm'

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

/** A half-typed date reads as empty, which would silently discard it. */
function checkDate(form: HTMLFormElement): FieldErrors {
  const date = form.elements.namedItem('applied_date') as HTMLInputElement
  return date.validity.badInput ? { applied_date: 'Enter a full date, or clear it.' } : {}
}

interface Props {
  /** The application to edit. Left out to add a new one. */
  application?: Application
  onCancel: () => void
  onSaved: (saved: Application) => void
}

export function ApplicationForm({ application, onCancel, onSaved }: Props) {
  const { field, row, textRow, ...form } = useRecordForm({
    initial: () => toValues(application),
    check: checkDate,
    send: async (values) => {
      const input = toInput(values)
      const saved = application
        ? await updateApplication(application.id, input)
        : await createApplication(input)
      onSaved(saved)
    },
  })

  return (
    <FormDialog
      {...form}
      title={application ? `Edit ${application.company}` : 'Add application'}
      onCancel={onCancel}
      hint="An application moved to Applied with no date gets today's."
    >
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
    </FormDialog>
  )
}
