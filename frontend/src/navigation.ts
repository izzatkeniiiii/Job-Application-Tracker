/**
 * The link into the detail page carries the view it was opened from, and that view's query string,
 * in the history entry, so the way back returns there with its filters, search and sort.
 */

export type View = '/' | '/board'

export function detailLink(id: number, search: string, view: View = '/') {
  return { to: `/applications/${id}`, state: { view, search } }
}

/** `state` is whatever the history entry holds. It is empty when the page was opened by URL. */
export function backLink(state: unknown): { pathname: View; search: string } {
  const { view, search } = (state ?? {}) as { view?: unknown; search?: unknown }
  return {
    pathname: view === '/board' ? '/board' : '/',
    search: typeof search === 'string' ? search : '',
  }
}
