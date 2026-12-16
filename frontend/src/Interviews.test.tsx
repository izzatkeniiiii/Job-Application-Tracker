import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { application, interview, stubApi } from './test/fakeApi'
import { address, click, renderApp } from './test/renderApp'

beforeEach(() => {
  // A zone with a daylight saving gap, so a time put through `new Date()` would show wrong.
  vi.stubEnv('TZ', 'America/Los_Angeles')
  // Sunday 10 Jan 2027, noon, on the user's clock. Only Date is faked, so waiting still works.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-10T20:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

const acme = application({ id: 1, company: 'Acme', role: 'Backend Engineer', status: 'applied' })
const globex = application({ id: 2, company: 'Globex', role: 'Designer', status: 'offer' })

const region = (name: string | RegExp) => screen.getByRole('region', { name })
/** The entries of one labelled list, each as its visible and spoken text. */
const entries = (name: string | RegExp) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((item) => item.textContent)
const panel = () => screen.findByRole('list', { name: /Upcoming interviews/ })
/** Scoped to the dialog, since the page behind also has a "Notes" region. */
const field = (label: string) =>
  within(screen.getByRole('dialog')).getByLabelText(new RegExp(`^${label}`)) as HTMLInputElement
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } })
const inDialog = (name: string) =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }))
const requests = (api: ReturnType<typeof stubApi>, method: string) =>
  api.mock.calls.filter(([, init]) => init?.method === method)

async function openDetail() {
  renderApp('/applications/1')
  await screen.findByRole('heading', { level: 2, name: 'Acme' })
}

test('an added interview shows on the application and in the upcoming panel', async () => {
  const api = stubApi([acme])
  await openDetail()
  expect(within(region('Interviews')).getByText(/No interviews yet/)).toBeTruthy()

  click('Add interview')
  type('Date and time', '2027-01-11T14:30')
  type('Type', 'behavioral')
  type('Interviewer', 'Dana Scully')
  type('Notes', 'Bring two examples')
  click('Save')

  expect(await screen.findByText('Interview added.')).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  await screen.findByRole('list', { name: 'Upcoming' })
  const [added] = entries('Upcoming')
  for (const text of ['Mon 11 Jan 2027', '14:30', 'Tomorrow', 'Behavioral']) {
    expect(added).toContain(text)
  }
  for (const text of ['With Dana Scully', 'Bring two examples', 'Outcome: Pending']) {
    expect(added).toContain(text)
  }
  // The time goes to the API exactly as typed, with no zone.
  const [[, init]] = requests(api, 'POST')
  expect(JSON.parse(init!.body as string).scheduled_at).toBe('2027-01-11T14:30')
  // The application's status is the user's to change.
  expect(within(region('Status history')).getAllByRole('listitem')).toHaveLength(1)

  fireEvent.click(screen.getByRole('link', { name: /Back to applications/ }))
  await panel()
  const [upcoming] = entries(/Upcoming interviews/)
  for (const text of ['Acme', 'Backend Engineer', '14:30', 'Tomorrow', 'Behavioral', 'Pending']) {
    expect(upcoming).toContain(text)
  }
})

test('separates past from upcoming, soonest first, with the times as they were typed', async () => {
  stubApi([acme], {}, [
    interview({ id: 1, scheduled_at: '2026-12-20T09:00:00', kind: 'phone_screen' }),
    // Clocks in this zone skip from 02:00 to 03:00 that day.
    interview({ id: 2, scheduled_at: '2027-03-14T02:30:00', kind: 'final' }),
    interview({ id: 3, scheduled_at: '2027-01-10T12:30:00', kind: 'onsite' }),
    interview({ id: 4, scheduled_at: '2027-01-10T11:30:00', kind: 'other' }),
  ])
  await openDetail()

  const upcoming = entries('Upcoming')
  expect(upcoming).toHaveLength(2)
  expect(upcoming[0]).toContain('Sun 10 Jan 2027 12:30 Today')
  expect(upcoming[1]).toContain('Sun 14 Mar 2027 02:30')
  const past = entries('Past')
  expect(past).toHaveLength(2)
  expect(past[0]).toContain('Sun 20 Dec 2026 09:00')
  expect(past[1]).toContain('Sun 10 Jan 2027 11:30 Today')
})

test('editing starts from the stored values, and a new outcome shows in both places', async () => {
  const api = stubApi([acme], {}, [
    interview({
      scheduled_at: '2027-01-11T14:30:00',
      kind: 'final',
      interviewer: 'Dana',
      notes: 'Old notes',
    }),
  ])
  await openDetail()

  click(/^Edit Final interview on Mon 11 Jan 2027 at 14:30/)
  expect(field('Date and time').value).toBe('2027-01-11T14:30')
  expect(field('Type').value).toBe('final')
  expect(field('Interviewer').value).toBe('Dana')
  expect(field('Notes').value).toBe('Old notes')
  type('Outcome', 'passed')
  type('Notes', '')
  click('Save')

  expect(await screen.findByText('Interview saved.')).toBeTruthy()
  await vi.waitFor(() => expect(entries('Upcoming')[0]).toContain('Outcome: Passed'))
  const [edited] = entries('Upcoming')
  expect(edited).toContain('14:30')
  expect(edited).not.toContain('Old notes')
  const [[, init]] = requests(api, 'PATCH')
  expect(JSON.parse(init!.body as string)).toEqual({
    scheduled_at: '2027-01-11T14:30',
    kind: 'final',
    interviewer: 'Dana',
    notes: null,
    outcome: 'passed',
  })

  fireEvent.click(screen.getByRole('link', { name: /Back to applications/ }))
  await panel()
  expect(entries(/Upcoming interviews/)[0]).toContain('Outcome: Passed')
})

test('deletes an interview only after confirmation', async () => {
  const api = stubApi([acme], {}, [interview({ scheduled_at: '2027-01-11T14:30:00' })])
  await openDetail()
  const remove = /^Delete Technical interview/

  click(remove)
  const dialog = screen.getByRole('dialog', { name: 'Delete interview?' })
  expect(dialog.textContent).toContain('Technical interview on Mon 11 Jan 2027 at 14:30')
  inDialog('Cancel')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(requests(api, 'DELETE')).toHaveLength(0)

  click(remove)
  inDialog('Delete')

  expect(await screen.findByText(/No interviews yet/)).toBeTruthy()
  expect(screen.getByText('Interview deleted.')).toBeTruthy()
  expect(requests(api, 'DELETE')).toHaveLength(1)
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add interview' })),
  )
})

test('asks for the date and time before sending anything', async () => {
  const api = stubApi([acme])
  await openDetail()

  click('Add interview')
  click('Save')

  expect(screen.getByText('This field is required.')).toBeTruthy()
  expect(field('Date and time').getAttribute('aria-invalid')).toBe('true')
  await vi.waitFor(() => expect(document.activeElement).toBe(field('Date and time')))
  expect(requests(api, 'POST')).toHaveLength(0)
})

test('the panel links to each application and ignores the list filters', async () => {
  stubApi([acme, globex], {}, [
    interview({ id: 1, application_id: 1, scheduled_at: '2027-01-15T10:00:00' }),
    interview({ id: 2, application_id: 2, scheduled_at: '2027-01-12T16:00:00', kind: 'onsite' }),
  ])
  renderApp('/?status=offer')
  await panel()

  // Acme is filtered out of the table, not out of the panel.
  expect(screen.queryByRole('cell', { name: 'Backend Engineer' })).toBeNull()
  const list = entries(/Upcoming interviews/)
  expect(list).toHaveLength(2)
  expect(list[0]).toContain('Tue 12 Jan 2027 16:00')
  expect(list[0]).toContain('Globex')
  expect(list[1]).toContain('Fri 15 Jan 2027 10:00')
  expect(list[1]).toContain('Acme')

  fireEvent.click(within(screen.getByRole('list', { name: /Upcoming/ })).getByText('Acme'))
  await screen.findByRole('heading', { level: 2, name: 'Acme' })
  expect(address()).toBe('/applications/1')
  fireEvent.click(screen.getByRole('link', { name: /Back to applications/ }))
  expect(address()).toBe('/?status=offer')
})

test('the panel says quietly when nothing is coming up', async () => {
  stubApi([acme])
  renderApp()

  expect(await screen.findByText('No interviews in the next 14 days.')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('a failing panel leaves the list working and can be retried', async () => {
  const api = stubApi([acme], {}, [interview({ scheduled_at: '2027-01-11T14:30:00' })])
  const answer = api.getMockImplementation()!
  api.mockImplementation(async (input, init) =>
    input.startsWith('/api/interviews/')
      ? new Response('', { status: 500 })
      : answer(input, init),
  )
  renderApp()

  expect(await screen.findByText(/Could not load upcoming interviews/)).toBeTruthy()
  expect(await screen.findByRole('link', { name: 'Acme' })).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()

  api.mockImplementation(answer)
  click('Try again')

  expect(await panel()).toBeTruthy()
  expect(screen.queryByText(/Could not load/)).toBeNull()
})

test('retrying a failed list also reloads the panel', async () => {
  const api = stubApi([acme], {}, [interview({ scheduled_at: '2027-01-11T14:30:00' })])
  const answer = api.getMockImplementation()!
  api.mockImplementation(async () => new Response('', { status: 502 }))
  renderApp()
  await screen.findByRole('alert')
  await screen.findByText(/Could not load upcoming interviews/)

  api.mockImplementation(answer)
  click('Retry')

  expect(await panel()).toBeTruthy()
})

test('deleting an application takes its interviews out of the panel', async () => {
  stubApi([acme, globex], {}, [interview({ scheduled_at: '2027-01-11T14:30:00' })])
  renderApp()
  await panel()

  click('Delete Backend Engineer at Acme')
  inDialog('Delete')

  expect(await screen.findByText('No interviews in the next 14 days.')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Globex' })).toBeTruthy()
})
