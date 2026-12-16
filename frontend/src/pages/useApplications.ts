import { useCallback } from 'react'
import { getStats, listApplications } from '../api'
import { toSearchParams } from '../filters'
import type { Filters } from '../types'
import { useLoad } from './useLoad'

/** The rows and counts for the given filters. `reload` fetches again after a change. */
export function useApplications(filters: Filters) {
  const query = toSearchParams({ ...filters, q: filters.q.trim() }).toString()

  const load = useCallback(
    async (signal: AbortSignal) => {
      const params = new URLSearchParams(query)
      const [applications, stats] = await Promise.all([
        listApplications(params, signal),
        getStats(signal),
      ])
      // `filtered` describes the request these rows answered, which can trail the URL.
      return { applications, stats, filtered: params.has('q') || params.has('status') }
    },
    [query],
  )

  return useLoad(load)
}
