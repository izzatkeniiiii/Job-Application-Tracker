import { useCallback, useState, type ReactNode } from 'react'
import { Link, useLocation, useParams, type To } from 'react-router'
import { getApplication } from '../api'
import { ApplicationForm } from '../components/ApplicationForm'
import { Loading, LoadError } from '../components/LoadState'
import { NotFound } from '../components/NotFound'
import { StatusBadge } from '../components/StatusBadge'
import { Timeline } from '../components/Timeline'
import { formatDay, formatInstant } from '../dates'
import { listLink } from '../navigation'
import type { ApplicationDetail } from '../types'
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
  const backTo = listLink(useLocation().state)

  if (id === null) return <ApplicationNotFound backTo={backTo} />
  // Keyed, so nothing loaded or typed for one application carries over to another.
  return <Detail key={id} id={id} backTo={backTo} />
}

function Detail({ id, backTo }: { id: number; backTo: To }) {
  const load = useCallback((signal: AbortSignal) => getApplication(id, signal), [id])
  const { state, reload, retry } = useLoad(load)
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState('')

  if (state.kind === 'ready' && state.data === null) return <ApplicationNotFound backTo={backTo} />

  const application = state.kind === 'ready' ? state.data : null

  return (
    <div className="detail-page">
      <div className="detail-top">
        <Link className="back-link" to={backTo}>
          <span aria-hidden="true">← </span>Back to applications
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
          onEdit={() => {
            setNotice('')
            setEditing(true)
          }}
        />
      )}
      {application && editing && (
        <ApplicationForm
          application={application}
          onCancel={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false)
            setNotice(`Saved ${saved.company}.`)
            reload()
          }}
        />
      )}
    </div>
  )
}

const notGiven = <span className="muted">Not given</span>

function Summary({
  application,
  onEdit,
}: {
  application: ApplicationDetail
  onEdit: () => void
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
