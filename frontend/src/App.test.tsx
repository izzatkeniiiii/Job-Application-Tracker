import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { expect, test, vi } from 'vitest'
import App from './App'
import { application, stubApi } from './test/fakeApi'

const acme = application({
  id: 1,
  company: 'Acme',
  status: 'applied',
  applied_date: '2026-12-16',
  job_url: 'https://acme.example/jobs/1',
})
const globex = application({ id: 2, company: 'Globex', status: 'offer', role: 'Designer' })

/** Shows the address bar, and offers the browser's back button. */
function Address() {
  const { search } = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <output data-testid="address">{search}</output>
      <button onClick={() => navigate(-1)}>Browser back</button>
    </>
  )
}

function renderAt(url = '/') {
  render(
    <MemoryRouter initialEntries={[url]} useTransitions={false}>
      <App />
      <Address />
    </MemoryRouter>,
  )
}

const address = () => screen.getByTestId('address').textContent
const row = (company: string) => screen.queryByRole('button', { name: `Edit ${company}` })
const findRow = (company: string) => screen.findByRole('button', { name: `Edit ${company}` })
const tile = (name: RegExp) =>
  within(screen.getByRole('list', { name: 'Show applications by status' })).getByRole('button', {
    name,
  })
const checkbox = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement
const search = () => screen.getByRole('searchbox') as HTMLInputElement
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

test('lists applications with their status, applied day and posting link', async () => {
  stubApi([acme])
  renderAt()

  const cells = await screen.findByRole('row', { name: /Acme/ })
  expect(within(cells).getByText('Applied')).toBeTruthy()
  expect(within(cells).getByText('16 Dec 2026')).toBeTruthy()
  const link = within(cells).getByRole('link', { name: /Job posting/ })
  expect(link.getAttribute('href')).toBe('https://acme.example/jobs/1')
  expect(link.getAttribute('target')).toBe('_blank')
})

test('takes its filters from the URL', async () => {
  stubApi([acme, globex])
  renderAt('/?status=offer&q=glo')

  expect(await findRow('Globex')).toBeTruthy()
  expect(row('Acme')).toBeNull()
  expect(checkbox('Offer').checked).toBe(true)
  expect(search().value).toBe('glo')
})

test('writes status filters to the URL, several at once, and back undoes them', async () => {
  stubApi([acme, globex])
  renderAt()
  await findRow('Acme')

  fireEvent.click(checkbox('Offer'))
  await vi.waitFor(() => expect(row('Acme')).toBeNull())
  expect(address()).toBe('?status=offer')

  fireEvent.click(checkbox('Applied'))
  expect(await findRow('Acme')).toBeTruthy()
  expect(row('Globex')).toBeTruthy()
  expect(address()).toBe('?status=applied&status=offer')

  click('Browser back')
  await vi.waitFor(() => expect(row('Acme')).toBeNull())
  expect(checkbox('Applied').checked).toBe(false)
})

test('a summary count filters to its status, and the total clears the filter', async () => {
  stubApi([acme, globex])
  renderAt('/?q=acme')
  await findRow('Acme')

  fireEvent.click(tile(/Offer 1/))
  expect(await findRow('Globex')).toBeTruthy()
  expect(row('Acme')).toBeNull()
  expect(address()).toBe('?status=offer')

  fireEvent.click(tile(/Total 2/))
  expect(await findRow('Acme')).toBeTruthy()
  expect(address()).toBe('')
})

test('searching replaces the history entry instead of adding one per keystroke', async () => {
  stubApi([acme, globex])
  renderAt()
  await findRow('Acme')
  fireEvent.click(checkbox('Offer'))

  for (const q of ['g', 'gl', 'glo']) fireEvent.change(search(), { target: { value: q } })
  expect(address()).toBe('?status=offer&q=glo')

  // One step back leaves both the search and the checkbox behind.
  click('Browser back')
  expect(address()).toBe('')
})

test('a slow answer to an earlier search does not replace a newer one', async () => {
  const api = stubApi([acme, globex])
  renderAt()
  await findRow('Acme')

  const answer = api.getMockImplementation()!
  let releaseSlow = () => {}
  api.mockImplementation(async (input, init) => {
    if (input.endsWith('q=acme')) await new Promise<void>((resolve) => (releaseSlow = resolve))
    return answer(input, init)
  })
  fireEvent.change(search(), { target: { value: 'acme' } })
  fireEvent.change(search(), { target: { value: 'globex' } })
  await vi.waitFor(() => expect(row('Acme')).toBeNull())
  releaseSlow()
  await new Promise((resolve) => setTimeout(resolve, 20))

  expect(row('Globex')).toBeTruthy()
  expect(row('Acme')).toBeNull()
})

test('tells "no applications yet" apart from "nothing matches"', async () => {
  stubApi([])
  renderAt('/?status=offer')

  expect(await screen.findByRole('heading', { name: 'No applications yet' })).toBeTruthy()
  expect(screen.queryByText('Nothing matches')).toBeNull()

  click('Add your first application')
  fireEvent.change(screen.getByLabelText(/^Company/), {
    target: { value: 'Initech' },
  })
  fireEvent.change(screen.getByLabelText(/^Role/), { target: { value: 'QA' } })
  click('Save')

  // The new wishlist entry is hidden by the offer filter.
  expect(await screen.findByRole('heading', { name: 'Nothing matches' })).toBeTruthy()
  expect(screen.getByText('Added Initech.')).toBeTruthy()
  expect(tile(/Total 1/)).toBeTruthy()

  click('Clear filters')
  expect(await findRow('Initech')).toBeTruthy()
})

test('deletes only after confirmation, and updates the counts', async () => {
  const api = stubApi([acme, globex])
  renderAt()
  const deleteCalls = () => api.mock.calls.filter(([, init]) => init?.method === 'DELETE')

  fireEvent.click(await screen.findByRole('button', { name: 'Delete Engineer at Acme' }))
  const dialog = screen.getByRole('dialog', { name: 'Delete application?' })
  expect(dialog.textContent).toContain('Engineer at Acme')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(row('Acme')).toBeTruthy()
  expect(deleteCalls()).toHaveLength(0)

  click('Delete Engineer at Acme')
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))

  await vi.waitFor(() => expect(row('Acme')).toBeNull())
  expect(deleteCalls()).toHaveLength(1)
  expect(tile(/Total 1/)).toBeTruthy()
  expect(tile(/Applied 0/)).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add application' }))
})

test('says the API is unreachable and loads on retry', async () => {
  const api = stubApi([acme])
  const answer = api.getMockImplementation()!
  api.mockImplementation(async () => new Response('', { status: 502 }))
  renderAt()

  expect((await screen.findByRole('alert')).textContent).toContain("Can't reach the API")

  api.mockImplementation(answer)
  click('Retry')

  expect(await findRow('Acme')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})
