import { vi } from 'vitest'
import {
  STATUSES,
  type Application,
  type Interview,
  type Stats,
  type StatusEvent,
} from '../types'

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

export function interview(fields: Partial<Interview> & { scheduled_at: string }): Interview {
  return {
    id: 1,
    application_id: 1,
    kind: 'technical',
    interviewer: null,
    notes: null,
    outcome: 'pending',
    created_at: '2026-12-01T09:00:00Z',
    updated_at: '2026-12-01T09:00:00Z',
    ...fields,
  }
}

/** YYYY-MM-DDTHH:MM:SS on the local clock, `days` from now. */
function wallClock(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19)
}

const soonestFirst = (a: Interview, b: Interview) => a.scheduled_at.localeCompare(b.scheduled_at)

/** As the API stores a typed time: to the minute. */
const stored = (body: Interview) => ({
  ...body,
  scheduled_at: `${body.scheduled_at.slice(0, 16)}:00`,
})

/**
 * Stands in for the backend: list (status and q), detail, stats, create, update and delete over
 * arrays, plus the interview routes. Each application starts with its creation event unless
 * `history` gives its events.
 */
export function stubApi(
  initial: Application[] = [],
  history: Record<number, StatusEvent[]> = {},
  initialInterviews: Interview[] = [],
) {
  let rows = [...initial]
  let interviews = [...initialInterviews]
  let nextEventId = 100
  let nextInterviewId = 100
  const events = new Map<number, StatusEvent[]>()
  const record = (row: Application, from: StatusEvent['from_status'], at: string) => {
    const event = { id: nextEventId++, from_status: from, to_status: row.status, changed_at: at }
    events.set(row.id, [...(events.get(row.id) ?? []), event])
  }
  for (const row of initial) {
    if (history[row.id]) events.set(row.id, history[row.id])
    else record(row, null, row.created_at)
  }

  function answerInterview(path: string, method: string | undefined, body: Interview) {
    if (path === '/api/interviews/upcoming') {
      const [from, to] = [wallClock(0), wallClock(14)]
      return Response.json(
        interviews
          .filter((each) => each.scheduled_at >= from && each.scheduled_at <= to)
          .sort(soonestFirst)
          .map((each) => {
            const { company, role } = rows.find((row) => row.id === each.application_id)!
            return { ...each, company, role }
          }),
      )
    }
    const added = /^\/api\/applications\/(\d+)\/interviews$/.exec(path)
    if (added) {
      const saved = interview({
        ...stored(body),
        id: nextInterviewId++,
        application_id: Number(added[1]),
      })
      interviews.push(saved)
      return Response.json(saved, { status: 201 })
    }
    const current = interviews.find((each) => path === `/api/interviews/${each.id}`)
    if (!current) return Response.json({ detail: 'Interview not found' }, { status: 404 })
    if (method === 'DELETE') {
      interviews = interviews.filter((each) => each !== current)
      return new Response(null, { status: 204 })
    }
    const saved = stored({ ...current, ...body })
    interviews = interviews.map((each) => (each === current ? saved : each))
    return Response.json(saved)
  }

  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://test')
    if (url.pathname === '/api/stats') {
      const by_status = Object.fromEntries(
        STATUSES.map((status) => [status, rows.filter((row) => row.status === status).length]),
      ) as Stats['by_status']
      return Response.json({ total: rows.length, by_status })
    }
    if (url.pathname.includes('/interviews')) {
      const body = init?.body ? JSON.parse(init.body as string) : undefined
      return answerInterview(url.pathname, init?.method, body)
    }
    if (init?.method === 'DELETE') {
      const gone = rows.find((row) => url.pathname === `/api/applications/${row.id}`)
      rows = rows.filter((row) => row !== gone)
      interviews = interviews.filter((each) => each.application_id !== gone?.id)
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
        return Response.json({
          ...row,
          status_events: events.get(row.id),
          interviews: interviews.filter((each) => each.application_id === row.id).sort(soonestFirst),
        })
      }
      const saved: Application = {
        ...row,
        ...JSON.parse(init.body as string),
        updated_at: '2026-12-05T10:00:00Z',
      }
      if (saved.status === 'applied') saved.applied_date ??= '2026-12-05'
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
