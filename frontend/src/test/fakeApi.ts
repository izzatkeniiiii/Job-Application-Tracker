import { vi } from 'vitest'
import { STATUSES, type Application, type Stats, type StatusEvent } from '../types'

export function application(fields: Partial<Application> & { company: string }): Application {
  return {
    id: 1,
    role: 'Engineer',
    location: null,
    job_url: null,
    status: 'wishlist',
    applied_date: null,
    salary_range: null,
    contact: null,
    notes: null,
    created_at: '2026-12-01T09:00:00Z',
    updated_at: '2026-12-01T09:00:00Z',
    ...fields,
  }
}

/**
 * Stands in for the backend: list (status and q), detail, stats, create, update and delete over an
 * array. Each row starts with its creation event unless `history` gives its events.
 */
export function stubApi(initial: Application[] = [], history: Record<number, StatusEvent[]> = {}) {
  let rows = [...initial]
  let nextEventId = 100
  const events = new Map<number, StatusEvent[]>()
  const record = (row: Application, from: StatusEvent['from_status'], at: string) => {
    const event = { id: nextEventId++, from_status: from, to_status: row.status, changed_at: at }
    events.set(row.id, [...(events.get(row.id) ?? []), event])
  }
  for (const row of initial) {
    if (history[row.id]) events.set(row.id, history[row.id])
    else record(row, null, row.created_at)
  }
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://test')
    if (url.pathname === '/api/stats') {
      const by_status = Object.fromEntries(
        STATUSES.map((status) => [status, rows.filter((row) => row.status === status).length]),
      ) as Stats['by_status']
      return Response.json({ total: rows.length, by_status })
    }
    if (init?.method === 'DELETE') {
      rows = rows.filter((row) => url.pathname !== `/api/applications/${row.id}`)
      return new Response(null, { status: 204 })
    }
    if (init?.method === 'POST') {
      const saved = application({ ...JSON.parse(init.body as string), id: rows.length + 1 })
      rows.push(saved)
      record(saved, null, saved.created_at)
      return Response.json(saved, { status: 201 })
    }
    if (url.pathname.startsWith('/api/applications/')) {
      const row = rows.find((each) => url.pathname === `/api/applications/${each.id}`)
      if (!row) return Response.json({ detail: 'Application not found' }, { status: 404 })
      if (init?.method !== 'PATCH') {
        return Response.json({ ...row, status_events: events.get(row.id), interviews: [] })
      }
      const saved: Application = { ...row, ...JSON.parse(init.body as string) }
      rows = rows.map((each) => (each === row ? saved : each))
      if (saved.status !== row.status) record(saved, row.status, '2026-12-05T10:00:00Z')
      return Response.json(saved)
    }
    const statuses: string[] = url.searchParams.getAll('status')
    const q = (url.searchParams.get('q') ?? '').toLowerCase()
    return Response.json(
      rows.filter(
        (row) =>
          (statuses.length === 0 || statuses.includes(row.status)) &&
          `${row.company} ${row.role}`.toLowerCase().includes(q),
      ),
    )
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
