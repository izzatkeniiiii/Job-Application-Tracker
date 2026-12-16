import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { application, stubApi } from '../test/fakeApi'
import { address, click, renderApp } from '../test/renderApp'

// A zone far from UTC, so that a time shown without conversion fails.
beforeEach(() => {
  vi.stubEnv('TZ', 'America/Los_Angeles')
})

const acme = application({
  id: 1,
  company: 'Acme',
  role: 'Backend Engineer',
  location: 'Remote',
  job_url: 'https://acme.example/jobs/1',
  status: 'interviewing',
  applied_date: '2026-12-03',
  salary_range: '80-95k',
  contact: 'Dana',
  notes: 'First line\nSecond line',
})
const globex = application({ id: 2, company: 'Globex' })

const history = {
  1: [
    { id: 1, from_status: null, to_status: 'wishlist', changed_at: '2026-12-01T17:05:00Z' },
    { id: 2, from_status: 'wishlist', to_status: 'applied', changed_at: '2026-12-03T18:00:00Z' },
    { id: 3, from_status: 'applied', to_status: 'interviewing', changed_at: '2026-12-10T07:30:00Z' },
  ],
} as const

const heading = (name: string) => screen.findByRole('heading', { level: 2, name })
const timeline = () =>
  within(screen.getByRole('region', { name: 'Status history' }))
    .getAllByRole('listitem')
    .map((item) => Array.from(item.children, (child) => child.textContent))

test('shows every field, with the job URL as a link to a new tab', async () => {
  stubApi([acme])
  renderApp('/applications/1')
  await heading('Acme')

  for (const text of ['Backend Engineer', 'Remote', '80-95k', 'Dana', '3 Dec 2026']) {
    expect(screen.getByText(text)).toBeTruthy()
  }
  const link = screen.getByRole('link', { name: /acme\.example\/jobs\/1/ })
  expect(link.getAttribute('href')).toBe('https://acme.example/jobs/1')
  expect(link.getAttribute('target')).toBe('_blank')
  const notes = within(screen.getByRole('region', { name: 'Notes' })).getByText(/First line/)
  expect(notes.textContent).toBe('First line\nSecond line')
})

test('lists the history oldest first, in local time, naming creation and changes', async () => {
  stubApi([acme], { 1: [...history[1]] })
  renderApp('/applications/1')
  await heading('Acme')

  expect(timeline()).toEqual([
    ['Added as Wishlist', '1 Dec 2026, 09:05'],
    ['Moved from Wishlist to Applied', '3 Dec 2026, 10:00'],
    ['Moved from Applied to Interviewing', '9 Dec 2026, 23:30'],
  ])
})

test('saving an edit refreshes the page and its history', async () => {
  stubApi([acme])
  renderApp('/applications/1')
  await heading('Acme')
  expect(timeline()).toHaveLength(1)

  click('Edit')
  fireEvent.change(screen.getByLabelText(/^Company/), { target: { value: 'Acme Labs' } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), { target: { value: 'offer' } })
  click('Save')

  expect(await heading('Acme Labs')).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('Saved Acme Labs.')).toBeTruthy()
  expect(timeline().map(([change]) => change)).toEqual([
    'Added as Interviewing',
    'Moved from Interviewing to Offer',
  ])
})

test.each([
  '/applications/9999',
  '/applications/abc',
  '/applications/0',
  '/applications/1.5',
  '/applications/99999999999999999999',
])('%s is not found, with a link back to the list', async (url) => {
  stubApi([acme])
  renderApp(url)

  expect(await screen.findByRole('heading', { name: 'Application not found' })).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: /Back to applications/ }))
  expect(address()).toBe('/')
})

test.each(['/nowhere', '/applications', '/applications/1/edit'])(
  '%s is not a page, and links back to the list',
  async (url) => {
    stubApi([acme])
    renderApp(url)

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: /Back to applications/ }))
    expect(await screen.findByRole('link', { name: 'Acme' })).toBeTruthy()
  },
)

test('says the API is unreachable and loads on retry', async () => {
  const api = stubApi([acme])
  const answer = api.getMockImplementation()!
  api.mockImplementation(async () => new Response('', { status: 502 }))
  renderApp('/applications/1')
  expect(screen.getByText('Loading application…')).toBeTruthy()

  expect((await screen.findByRole('alert')).textContent).toContain("Can't reach the API")

  api.mockImplementation(answer)
  click('Retry')

  expect(await heading('Acme')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('a slow answer for one application does not land on another', async () => {
  const api = stubApi([acme, globex])
  const answer = api.getMockImplementation()!
  let releaseSlow = () => {}
  api.mockImplementation(async (input, init) => {
    if (input === '/api/applications/1') {
      await new Promise<void>((resolve) => (releaseSlow = resolve))
    }
    return answer(input, init)
  })
  renderApp('/applications/2', '/applications/1')

  click('Browser back')
  expect(await heading('Globex')).toBeTruthy()
  releaseSlow()
  await new Promise((resolve) => setTimeout(resolve, 20))

  expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Globex')
})
