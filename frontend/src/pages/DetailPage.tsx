import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useParams, type To } from 'react-router'
import { deleteInterview, getApplication } from '../api'
import { ApplicationForm } from '../components/ApplicationForm'
import { DeleteDialog } from '../components/DeleteDialog'
import { InterviewForm } from '../components/InterviewForm'
import { InterviewList } from '../components/InterviewList'
import { Loading, LoadError } from '../components/LoadState'
import { NotFound } from '../components/NotFound'
import { StatusBadge } from '../components/StatusBadge'
import { Timeline } from '../components/Timeline'
import { formatDay, formatInstant, formatWallClock } from '../dates'
import { backLink, type View } from '../navigation'
import { KIND_LABELS, type ApplicationDetail, type Interview } from '../types'
import { useLoad } from './useLoad'
import './DetailPage.css'

/** The id in the URL, or null for text that no record can have. */
function parseId(text = ''): number | null {
  const id = Number(text)
  return /^[1-9]\d*$/.test(text) && Number.isSafeInteger(id) ? id : null
}

function ApplicationNotFound({ backTo }: { backTo: To }) {
  return (
    <NotFound title="Application not found" backTo={backTo}>
      It may have been deleted, or the address is wrong.
    </NotFound>
  )
}

export function DetailPage() {
  const id = parseId(useParams().id)
  const backTo = backLink(useLocation().state)

  if (id === null) return <ApplicationNotFound backTo={backTo} />
  // Keyed, so nothing loaded or typed for one application carries over to another.
  return <Detail key={id} id={id} backTo={backTo} />
}

type OpenDialog =
  | { kind: 'edit' }
  | { kind: 'add-interview' }
  | { kind: 'edit-interview'; interview: Interview }
  | { kind: 'delete-interview'; interview: Interview }
  | null

function Detail({ id, backTo }: { id: number; backTo: { pathname: View; search: string } }) {
  const load = useCallback((signal: AbortSignal) => getApplication(id, signal), [id])
  const { state, reload, retry } = useLoad(load)
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const [notice, setNotice] = useState('')
  const addInterviewButton = useRef<HTMLButtonElement>(null)
  const justChanged = useRef(false)

  // A change can remove the button that opened the dialog, such as a deleted interview's.
  useEffect(() => {
    if (!justChanged.current) return
    justChanged.current = false
    if (document.activeElement === document.body) addInterviewButton.current?.focus()
  }, [state])

  if (state.kind === 'ready' && state.data === null) return <ApplicationNotFound backTo={backTo} />

  const application = state.kind === 'ready' ? state.data : null

  function openDialog(next: OpenDialog) {
    setNotice('')
    setDialog(next)
  }

  const closeDialog = () => setDialog(null)

  function finishChange(message: string) {
    setDialog(null)
    setNotice(message)
    justChanged.current = true
    reload()
  }

  return (
    <div className="detail-page">
      <div className="detail-top">
        <Link className="back-link" to={backTo}>
          <span aria-hidden="true">← </span>
          {backTo.pathname === '/board' ? 'Back to board' : 'Back to applications'}
        </Link>
        <p className="notice" role="status">
          {notice}
        </p>
      </div>
      {state.kind === 'loading' && <Loading>Loading application…</Loading>}
      {state.kind === 'error' && <LoadError message={state.message} onRetry={retry} />}
      {application && (
        <Summary
          application={application}
          onEdit={() => openDialog({ kind: 'edit' })}
          interviews={
            <InterviewList
              interviews={application.interviews}
              addButtonRef={addInterviewButton}
              onAdd={() => openDialog({ kind: 'add-interview' })}
              onEdit={(interview) => openDialog({ kind: 'edit-interview', interview })}
              onDelete={(interview) => openDialog({ kind: 'delete-interview', interview })}
            />
          }
        />
      )}
      {application && dialog?.kind === 'edit' && (
        <ApplicationForm
          application={application}
          onCancel={closeDialog}
          onSaved={(saved) => finishChange(`Saved ${saved.company}.`)}
        />
      )}
      {dialog?.kind === 'add-interview' && (
        <InterviewForm
          applicationId={id}
          onCancel={closeDialog}
          onSaved={() => finishChange('Interview added.')}
        />
      )}
      {dialog?.kind === 'edit-interview' && (
        <InterviewForm
          applicationId={id}
          interview={dialog.interview}
          onCancel={closeDialog}
          onSaved={() => finishChange('Interview saved.')}
        />
      )}
      {dialog?.kind === 'delete-interview' && (
        <DeleteInterview
          interview={dialog.interview}
          onCancel={closeDialog}
          onDeleted={() => finishChange('Interview deleted.')}
        />
      )}
    </div>
  )
}

function DeleteInterview({
  interview,
  onCancel,
  onDeleted,
}: {
  interview: Interview
  onCancel: () => void
  onDeleted: () => void
}) {
  const { day, time } = formatWallClock(interview.scheduled_at)
  return (
    <DeleteDialog
      title="Delete interview?"
      remove={() => deleteInterview(interview.id)}
      onCancel={onCancel}
      onDeleted={onDeleted}
    >
      The <strong>{KIND_LABELS[interview.kind]}</strong> interview on{' '}
      <strong>
        {day} at {time}
      </strong>{' '}
      will be removed, with its notes.
    </DeleteDialog>
  )
}

const notGiven = <span className="muted">Not given</span>

function Summary({
  application,
  onEdit,
  interviews,
}: {
  application: ApplicationDetail
  onEdit: () => void
  /** The interviews card, which leads the main column. */
  interviews: ReactNode
}) {
  const { job_url, applied_date, created_at, updated_at } = application
  const fields: [label: string, value: ReactNode][] = [
    [
      'Applied date',
      applied_date ? (
        <time dateTime={applied_date}>{formatDay(applied_date)}</time>
      ) : (
        <span className="muted">Not yet</span>
      ),
    ],
    ['Location', application.location ?? notGiven],
    ['Salary range', application.salary_range ?? notGiven],
    ['Contact', application.contact ?? notGiven],
    [
      'Job URL',
      job_url ? (
        <a href={job_url} target="_blank" rel="noreferrer">
          {job_url} <span aria-hidden="true">↗</span>{' '}
          <span className="visually-hidden">(opens in a new tab)</span>
        </a>
      ) : (
        notGiven
      ),
    ],
    ['Added', <time dateTime={created_at}>{formatInstant(created_at)}</time>],
    ['Last updated', <time dateTime={updated_at}>{formatInstant(updated_at)}</time>],
  ]

  return (
    <>
      <div className="detail-heading">
        <div>
          <h2>{application.company}</h2>
          <p>
            <span>{application.role}</span> <StatusBadge status={application.status} />
          </p>
        </div>
        <button type="button" className="button button-primary" onClick={onEdit}>
          Edit
        </button>
      </div>
      <div className="detail-columns">
        <div className="detail-main">
          {interviews}
          <section className="card" aria-labelledby="details-heading">
            <h3 id="details-heading">Details</h3>
            <dl className="fields">
              {fields.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="card" aria-labelledby="notes-heading">
            <h3 id="notes-heading">Notes</h3>
            <p className="notes">
              {application.notes ?? <span className="muted">No notes yet</span>}
            </p>
          </section>
        </div>
        <section className="card" aria-labelledby="history-heading">
          <h3 id="history-heading">Status history</h3>
          <Timeline events={application.status_events} />
        </section>
      </div>
    </>
  )
}
