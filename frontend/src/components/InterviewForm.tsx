import { createInterview, updateInterview, type FieldErrors } from '../api'
import {
  KIND_LABELS,
  KINDS,
  OUTCOME_INFO,
  OUTCOMES,
  type Interview,
  type InterviewInput,
  type InterviewKind,
  type InterviewOutcome,
} from '../types'
import { FormDialog } from './FormDialog'
import { useRecordForm } from './useRecordForm'

type FormValues = Record<keyof InterviewInput, string> & {
  kind: InterviewKind
  outcome: InterviewOutcome
}

function toValues(interview?: Interview): FormValues {
  return {
    // Cut as text to what a datetime-local input holds. A Date could shift the time.
    scheduled_at: interview?.scheduled_at.slice(0, 16) ?? '',
    kind: interview?.kind ?? 'phone_screen',
    interviewer: interview?.interviewer ?? '',
    notes: interview?.notes ?? '',
    outcome: interview?.outcome ?? 'pending',
  }
}

function toInput(values: FormValues): InterviewInput {
  const optional = (value: string) => value.trim() || null
  return { ...values, interviewer: optional(values.interviewer), notes: optional(values.notes) }
}

/** A half-filled date and time reads as empty, so the two get different messages. */
function checkTime(form: HTMLFormElement): FieldErrors {
  const input = form.elements.namedItem('scheduled_at') as HTMLInputElement
  if (input.validity.badInput) return { scheduled_at: 'Enter both a date and a time.' }
  return input.value ? {} : { scheduled_at: 'This field is required.' }
}

interface Props {
  applicationId: number
  /** The interview to edit. Left out to add a new one. */
  interview?: Interview
  onCancel: () => void
  onSaved: () => void
}

export function InterviewForm({ applicationId, interview, onCancel, onSaved }: Props) {
  const { field, row, textRow, ...form } = useRecordForm({
    initial: () => toValues(interview),
    check: checkTime,
    send: async (values) => {
      const input = toInput(values)
      if (interview) await updateInterview(interview.id, input)
      else await createInterview(applicationId, input)
      onSaved()
    },
  })

  return (
    <FormDialog {...form} title={interview ? 'Edit interview' : 'Add interview'} onCancel={onCancel}>
      {textRow('scheduled_at', 'Date and time', { type: 'datetime-local', required: true })}
      {row(
        'kind',
        'Type',
        <select {...field('kind')}>
          {KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {KIND_LABELS[kind]}
            </option>
          ))}
        </select>,
      )}
      {textRow('interviewer', 'Interviewer')}
      {row(
        'outcome',
        'Outcome',
        <select {...field('outcome')}>
          {OUTCOMES.map((outcome) => (
            <option key={outcome} value={outcome}>
              {OUTCOME_INFO[outcome].label}
            </option>
          ))}
        </select>,
      )}
      {row('notes', 'Notes', <textarea {...field('notes')} rows={5} />, { wide: true })}
    </FormDialog>
  )
}
