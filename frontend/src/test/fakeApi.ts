import { vi } from 'vitest'
import { STATUSES, type Application, type Stats } from '../types'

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

/** Stands in for the backend: list (status and q), stats, create and delete over an array. */
export function stubApi(initial: Application[] = []) {
  let rows = [...initial]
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
      return Response.json(saved, { status: 201 })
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
