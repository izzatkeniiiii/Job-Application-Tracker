/**
 * The link into the detail page carries the list's query string in the history entry, so the way
 * back can restore the filters, search and sort.
 */

import type { To } from 'react-router'

export function detailLink(id: number, listSearch: string) {
  return { to: `/applications/${id}`, state: { listSearch } }
}

/** `state` is whatever the history entry holds. It is empty when the page was opened by URL. */
export function listLink(state: unknown): To {
  const search = (state as { listSearch?: unknown } | null)?.listSearch
  return { pathname: '/', search: typeof search === 'string' ? search : '' }
}
