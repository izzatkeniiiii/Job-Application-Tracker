import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ApplicationForm } from '../components/ApplicationForm'
import { Board } from '../components/Board'
import { Loading, LoadError } from '../components/LoadState'
import { SearchBox } from '../components/SearchBox'
import { parseFilters, toSearchParams } from '../filters'
import { useApplications } from './useApplications'
import type { Moves } from './useMoves'
import './ListPage.css'
import './BoardPage.css'

export function BoardPage({ moves }: { moves: Moves }) {
  const [params, setParams] = useSearchParams()
  const filters = parseFilters(params)
  // The board uses the search only. The list's status filter and sort stay in the URL untouched.
  const { state, reload, retry } = useApplications(
    parseFilters(new URLSearchParams({ q: filters.q })),
  )
  const [adding, setAdding] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const { clearNotice } = moves

  // "Moved …" is about what just happened, so it does not wait for a later visit.
  useEffect(() => clearNotice, [clearNotice])

  function search(q: string) {
    setParams(toSearchParams({ ...filters, q }), { replace: true })
  }

  function clearSearch() {
    search('')
    // The button that was clicked is about to disappear.
    searchInput.current?.focus()
  }

  function content() {
    if (state.kind === 'loading') return <Loading>Loading applications…</Loading>
    if (state.kind === 'error') return <LoadError message={state.message} onRetry={retry} />
    const { applications, stats, filtered } = state.data
    if (stats.total === 0) {
      return (
        <div className="placeholder">
          <h3>No applications yet</h3>
          <p>Add the first job you are interested in, then drag it along as it moves.</p>
          <button type="button" className="button button-primary" onClick={() => setAdding(true)}>
            Add your first application
          </button>
        </div>
      )
    }
    if (applications.length === 0) {
      return (
        <div className="placeholder">
          <h3>Nothing matches</h3>
          <p>No application fits the current search.</p>
          <button type="button" className="button" onClick={clearSearch}>
            Clear search
          </button>
        </div>
      )
    }
    const cards = moves.cards(applications)
    return (
      <>
        <div className="result-line">
          <p role="status">
            {filtered
              ? `Showing ${cards.length} of ${stats.total}`
              : `${cards.length} ${cards.length === 1 ? 'application' : 'applications'}`}
          </p>
          {filtered && (
            <button type="button" className="button button-small" onClick={clearSearch}>
              Clear search
            </button>
          )}
        </div>
        <Board applications={cards} saving={moves.pending} onMove={moves.move} />
      </>
    )
  }

  return (
    <>
      <div className="page-heading">
        <h2>Board</h2>
        <p className="notice" role="status">
          {moves.notice}
        </p>
      </div>

      {moves.failure && (
        <div className="error move-error" role="alert">
          <p>{moves.failure}</p>
          <button
            type="button"
            className="button button-small"
            onClick={() => {
              moves.dismissFailure()
              searchInput.current?.focus()
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="board-toolbar">
        <SearchBox value={filters.q} onChange={search} inputRef={searchInput} />
      </div>

      {content()}

      {adding && (
        <ApplicationForm
          onCancel={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            searchInput.current?.focus()
            reload()
          }}
        />
      )}
    </>
  )
}
