import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router'
import { ApiError, deleteApplication, exportApplications, listUpcomingInterviews } from '../api'
import { ApplicationForm } from '../components/ApplicationForm'
import { ApplicationTable } from '../components/ApplicationTable'
import { DeleteDialog } from '../components/DeleteDialog'
import { ImportDialog } from '../components/ImportDialog'
import { Loading, LoadError } from '../components/LoadState'
import { SearchBox } from '../components/SearchBox'
import { SummaryBar } from '../components/SummaryBar'
import { UpcomingInterviews } from '../components/UpcomingInterviews'
import { saveFile } from '../download'
import { parseFilters, toSearchParams } from '../filters'
import { STATUS_INFO, STATUSES, type Application, type Filters, type Status } from '../types'
import { useApplications } from './useApplications'
import { useLoad } from './useLoad'
import './ListPage.css'

type OpenDialog =
  | { kind: 'add' }
  | { kind: 'import' }
  | { kind: 'delete'; application: Application }
  | null

export function ListPage() {
  const [params, setParams] = useSearchParams()
  const filters = parseFilters(params)
  const { state, reload, retry } = useApplications(filters)
  // Loaded on its own: no filter applies to it, and its failure leaves the list alone.
  const upcoming = useLoad(listUpcomingInterviews)
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const [notice, setNotice] = useState('')
  const [exportError, setExportError] = useState('')
  const exporting = useRef(false)
  const addButton = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const justChanged = useRef(false)

  // A change can remove the control that opened the dialog, such as a deleted row's button.
  useEffect(() => {
    if (!justChanged.current) return
    justChanged.current = false
    if (document.activeElement === document.body) addButton.current?.focus()
  }, [state])

  function update(changes: Partial<Filters>, options?: { replace: boolean }) {
    const next = toSearchParams({ ...filters, ...changes })
    // Choosing what is already chosen must not add a history entry.
    if (next.toString() !== toSearchParams(filters).toString()) setParams(next, options)
  }

  function clearFilters() {
    update({ q: '', status: [] })
    // The button that was clicked is about to disappear.
    searchInput.current?.focus()
  }

  function toggleStatus(status: Status, checked: boolean) {
    update({
      status: STATUSES.filter((s) => (s === status ? checked : filters.status.includes(s))),
    })
  }

  function clearMessages() {
    setNotice('')
    setExportError('')
  }

  function openDialog(next: OpenDialog) {
    clearMessages()
    setDialog(next)
  }

  // Fetched rather than linked to, so that a failure shows here instead of downloading an error.
  async function exportAll() {
    if (exporting.current) return
    exporting.current = true
    clearMessages()
    try {
      const { filename, contents } = await exportApplications()
      saveFile(filename, contents)
      setNotice(`Downloaded ${filename}.`)
    } catch (caught) {
      if (!(caught instanceof ApiError)) throw caught
      setExportError(caught.message)
    } finally {
      exporting.current = false
    }
  }

  const closeDialog = () => setDialog(null)

  function reloadAll() {
    reload()
    upcoming.reload()
  }

  function finishChange(message: string) {
    setDialog(null)
    setNotice(message)
    justChanged.current = true
    reloadAll()
  }

  function content() {
    if (state.kind === 'loading') return <Loading>Loading applications…</Loading>
    if (state.kind === 'error') {
      // Whatever stopped the list has likely stopped the panel too.
      const retryBoth = () => {
        retry()
        upcoming.retry()
      }
      return <LoadError message={state.message} onRetry={retryBoth} />
    }
    const { applications, stats, filtered } = state.data
    if (stats.total === 0) {
      return (
        <div className="placeholder">
          <h3>No applications yet</h3>
          <p>Add the first job you are interested in, even if you have not applied yet.</p>
          <button
            type="button"
            className="button button-primary"
            onClick={() => openDialog({ kind: 'add' })}
          >
            Add your first application
          </button>
        </div>
      )
    }
    if (applications.length === 0) {
      return (
        <div className="placeholder">
          <h3>Nothing matches</h3>
          <p>No application fits the current search and status filter.</p>
          <button type="button" className="button" onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      )
    }
    return (
      <>
        <div className="result-line">
          <p role="status">
            {filtered
              ? `Showing ${applications.length} of ${stats.total}`
              : `${stats.total} ${stats.total === 1 ? 'application' : 'applications'}`}
          </p>
          {filtered && (
            <button type="button" className="button button-small" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
        <ApplicationTable
          applications={applications}
          sort={filters.sort}
          order={filters.order}
          onSort={(sort, order) => update({ sort, order })}
          onDelete={(application) => openDialog({ kind: 'delete', application })}
        />
      </>
    )
  }

  return (
    <>
      <div className="page-heading">
        <h2>Applications</h2>
        <p className="notice" role="status">
          {notice}
        </p>
        <button type="button" className="button" onClick={exportAll}>
          Export all
        </button>
        <button type="button" className="button" onClick={() => openDialog({ kind: 'import' })}>
          Import CSV
        </button>
        <button
          ref={addButton}
          type="button"
          className="button button-primary"
          onClick={() => openDialog({ kind: 'add' })}
        >
          Add application
        </button>
      </div>

      {exportError && (
        <p className="error" role="alert">
          Export failed. {exportError}
        </p>
      )}

      <UpcomingInterviews
        state={upcoming.state}
        onRetry={upcoming.retry}
        listSearch={params.toString()}
      />

      {state.kind === 'ready' && (
        <SummaryBar
          stats={state.data.stats}
          selected={filters.status}
          // Search is cleared too, so the table shows as many rows as the count that was clicked.
          onSelect={(status) => update({ status, q: '' })}
        />
      )}

      <div className="toolbar">
        <SearchBox
          value={filters.q}
          onChange={(q) => update({ q }, { replace: true })}
          inputRef={searchInput}
        />
        <fieldset className="status-filter">
          <legend>Filter by status</legend>
          {STATUSES.map((status) => (
            <label
              key={status}
              className="status-chip"
              style={{ '--status-color': STATUS_INFO[status].color } as CSSProperties}
            >
              <input
                type="checkbox"
                checked={filters.status.includes(status)}
                onChange={(event) => toggleStatus(status, event.target.checked)}
              />
              {STATUS_INFO[status].label}
            </label>
          ))}
        </fieldset>
      </div>

      {content()}

      {dialog?.kind === 'add' && (
        <ApplicationForm
          onCancel={closeDialog}
          onSaved={(saved) => finishChange(`Added ${saved.company}.`)}
        />
      )}
      {/* The report stays open, so the list behind it refreshes without closing the dialog. */}
      {dialog?.kind === 'import' && <ImportDialog onClose={closeDialog} onImported={reloadAll} />}
      {dialog?.kind === 'delete' && (
        <DeleteDialog
          title="Delete application?"
          remove={() => deleteApplication(dialog.application.id)}
          onCancel={closeDialog}
          onDeleted={() => finishChange(`Deleted ${dialog.application.company}.`)}
        >
          <strong>{dialog.application.role}</strong> at{' '}
          <strong>{dialog.application.company}</strong> will be removed along with its status history
          and interviews.
        </DeleteDialog>
      )}
    </>
  )
}
