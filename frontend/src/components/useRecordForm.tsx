/** The state and fields that the application and interview forms share. See FormDialog. */

import { useId, useRef, useState, type FormEvent, type HTMLAttributes, type ReactNode } from 'react'
import { ApiError, type FieldErrors, type FieldName } from '../api'

interface RowOptions {
  required?: boolean
  wide?: boolean
}

interface TextRowOptions extends RowOptions {
  type?: 'text' | 'url' | 'date' | 'datetime-local'
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode']
  placeholder?: string
}

interface Options<Values> {
  /** What the inputs hold to begin with: every value is a string, and empty means not given. */
  initial: () => Values
  /** Problems that only the browser can see, found before anything is sent. */
  check: (form: HTMLFormElement) => FieldErrors
  /** Sends the values. An ApiError thrown here is shown in the form. */
  send: (values: Values) => Promise<void>
}

export function useRecordForm<Values extends Partial<Record<FieldName, string>>>({
  initial,
  check,
  send,
}: Options<Values>) {
  const [values, setValues] = useState(initial)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string>()
  const [saving, setSaving] = useState(false)
  // A ref as well as state: a second submit can arrive before the next render.
  const inFlight = useRef(false)
  const id = useId()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return

    const problems = check(event.currentTarget)
    if (Object.keys(problems).length > 0) {
      setFormError('Please fix the highlighted fields.')
      setFieldErrors(problems)
      return
    }

    inFlight.current = true
    setSaving(true)
    setFormError(undefined)
    setFieldErrors({})
    try {
      await send(values)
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
  function field(name: keyof Values & FieldName) {
    const invalid = fieldErrors[name] !== undefined
    return {
      id: `${id}-${name}`,
      name,
      value: values[name] as string,
      onChange: (event: { target: { value: string } }) => {
        const { value } = event.target
        setValues((current) => ({ ...current, [name]: value }))
      },
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? `${id}-${name}-error` : undefined,
    }
  }

  function row(
    name: keyof Values & FieldName,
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

  function textRow(name: keyof Values & FieldName, label: string, options: TextRowOptions = {}) {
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

  return { field, row, textRow, submit, saving, fieldErrors, formError }
}
