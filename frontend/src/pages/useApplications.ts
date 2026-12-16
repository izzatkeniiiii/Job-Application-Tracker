import { useEffect, useState } from 'react'
import { ApiError, getStats, listApplications } from '../api'
import { toSearchParams } from '../filters'
import type { Application, Filters, Stats } from '../types'

export type ApplicationsState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  // `filtered` describes the request these rows answered, which can trail the URL.
  | { kind: 'ready'; applications: Application[]; stats: Stats; filtered: boolean }

/**
 * The rows and counts for the given filters. The last answer stays in place while the next one
 * loads. `reload` fetches again after a change.
 */
export function useApplications(filters: Filters) {
  const [state, setState] = useState<ApplicationsState>({ kind: 'loading' })
  const [version, setVersion] = useState(0)
  const query = toSearchParams({ ...filters, q: filters.q.trim() }).toString()

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams(query)
    Promise.all([listApplications(params, controller.signal), getStats(controller.signal)]).then(
      ([applications, stats]) => {
        // A newer request has replaced this one, so its answer must not land.
        if (controller.signal.aborted) return
        const filtered = params.has('q') || params.has('status')
        setState({ kind: 'ready', applications, stats, filtered })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        const message = error instanceof ApiError ? error.message : String(error)
        setState({ kind: 'error', message })
      },
    )
    return () => controller.abort()
  }, [query, version])

  const reload = () => setVersion((current) => current + 1)
  const retry = () => {
    setState({ kind: 'loading' })
    reload()
  }

  return { state, reload, retry }
}
