import { useId, useRef, useState, type FormEvent } from 'react'
import { ApiError, importApplications } from '../api'
import { CSV_COLUMNS, STATUSES, type ImportReport } from '../types'
import { Modal } from './Modal'
import './ImportDialog.css'

type Step =
  | { kind: 'choosing'; error?: string }
  | { kind: 'importing' }
  | { kind: 'done'; report: ImportReport }

interface Props {
  onClose: () => void
  /** Called once the file is in, while the report is still showing. */
  onImported: () => void
}

export function ImportDialog({ onClose, onImported }: Props) {
  const [step, setStep] = useState<Step>({ kind: 'choosing' })
  const input = useRef<HTMLInputElement>(null)
  const inFlight = useRef(false)
  const inputId = useId()
  const helpId = useId()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (inFlight.current) return
    const file = input.current?.files?.[0]
    if (!file) {
      setStep({ kind: 'choosing', error: 'Choose a CSV file first.' })
      return
    }
    inFlight.current = true
    setStep({ kind: 'importing' })
    try {
      const report = await importApplications(file)
      setStep({ kind: 'done', report })
      onImported()
    } catch (caught) {
      if (!(caught instanceof ApiError)) throw caught
      setStep({ kind: 'choosing', error: caught.message })
    } finally {
      inFlight.current = false
    }
  }

  const importing = step.kind === 'importing'

  return (
    <Modal title="Import CSV" busy={importing} onClose={onClose}>
      {step.kind === 'done' ? (
        <Report report={step.report} onClose={onClose} />
      ) : (
        <form onSubmit={submit}>
          <div id={helpId} className="import-help">
            <p>The first row names the columns. Only company and role are required:</p>
            <p>
              <code>{CSV_COLUMNS.join(', ')}</code>
            </p>
            <ul>
              <li>
                Dates are written <strong>YYYY-MM-DD</strong>, such as 2026-03-01. Excel changes them
                when it saves, so format that column as yyyy-mm-dd first.
              </li>
              <li>Status is one of {STATUSES.join(', ')}. Blank means wishlist.</li>
              <li>A row with the company, role and applied date of one you have is skipped.</li>
            </ul>
          </div>
          <label htmlFor={inputId} className="import-label">
            CSV file
          </label>
          <input
            ref={input}
            id={inputId}
            type="file"
            accept=".csv,text/csv"
            aria-describedby={helpId}
            onChange={() => setStep({ kind: 'choosing' })}
            disabled={importing}
          />
          {step.kind === 'choosing' && step.error && (
            <p className="error" role="alert">
              {step.error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="button" onClick={onClose} disabled={importing}>
              Cancel
            </button>
            {/* aria-disabled, not disabled, so the button keeps focus while importing. */}
            <button type="submit" className="button button-primary" aria-disabled={importing}>
              {importing ? 'Importing…' : 'Import'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}

function Report({ report, onClose }: { report: ImportReport; onClose: () => void }) {
  const { added, skipped, rejected } = report
  return (
    <>
      <div role="status">
        {added + skipped + rejected.length === 0 ? (
          <p>The file has column names but no rows, so nothing changed.</p>
        ) : (
          <ul className="import-counts">
            <li>
              <strong>{added}</strong> added
            </li>
            <li>
              <strong>{skipped}</strong> skipped as duplicates
            </li>
            <li>
              <strong>{rejected.length}</strong> rejected
            </li>
          </ul>
        )}
      </div>
      {rejected.length > 0 && (
        <>
          <p>
            Row numbers are the spreadsheet's, with the column names in row 1. Fix these rows and
            import the file again. Rows already added will be skipped.
          </p>
          {/* Focusable, so the keyboard can scroll a long list. */}
          <div className="import-rejected" tabIndex={0} role="region" aria-label="Rejected rows">
            <table>
              <thead>
                <tr>
                  <th scope="col">Row</th>
                  <th scope="col">Reason</th>
                </tr>
              </thead>
              <tbody>
                {rejected.map(({ row, reason }) => (
                  <tr key={row}>
                    <td>{row}</td>
                    <td>{reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="modal-actions">
        {/* The Import button is gone, so focus would otherwise fall out of the dialog. */}
        <button type="button" className="button button-primary" onClick={onClose} autoFocus>
          Done
        </button>
      </div>
    </>
  )
}
