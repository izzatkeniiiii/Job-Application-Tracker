/** The list filters and their URL form. The same query string is sent to the API. */

import { STATUSES, type Filters, type SortKey, type SortOrder } from './types'

const SORT_KEYS: SortKey[] = ['updated_at', 'applied_date', 'company']
const DEFAULT_SORT: SortKey = 'updated_at'
const DEFAULT_ORDER: SortOrder = 'desc'

/** Drops anything the API would reject, so a hand-edited URL still shows the list. */
export function parseFilters(params: URLSearchParams): Filters {
  const requested = params.getAll('status')
  const sort = SORT_KEYS.find((key) => key === params.get('sort'))
  return {
    status: STATUSES.filter((status) => requested.includes(status)),
    q: params.get('q') ?? '',
    sort: sort ?? DEFAULT_SORT,
    order: params.get('order') === 'asc' ? 'asc' : DEFAULT_ORDER,
  }
}

/** Defaults are left out, so an unfiltered list has a clean URL. */
export function toSearchParams({ status, q, sort, order }: Filters): URLSearchParams {
  const params = new URLSearchParams()
  for (const value of status) params.append('status', value)
  if (q) params.set('q', q)
  if (sort !== DEFAULT_SORT) params.set('sort', sort)
  if (order !== DEFAULT_ORDER) params.set('order', order)
  return params
}
