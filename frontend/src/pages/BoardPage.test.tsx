import { fireEvent, screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { application, stubApi } from '../test/fakeApi'
import { address, click, renderApp } from '../test/renderApp'

const acme = application({ id: 1, company: 'Acme', status: 'applied', applied_date: '2026-12-03' })
const globex = application({ id: 2, company: 'Globex', status: 'wishlist' })

type Fetch = (input: string, init?: RequestInit) => Promise<Response>

/** Answers the requests that match in another way. `real` is what the API would have done. */
function intercept(
  fetchMock: ReturnType<typeof stubApi>,
  matches: (input: string, method: string) => boolean,
  answer: (real: () => Promise<Response>) => Promise<Response>,
) {
  const real = fetchMock.getMockImplementation() as Fetch
  fetchMock.mockImplementation((input: string, init?: RequestInit) =>
    matches(input, init?.method ?? 'GET')
      ? answer(() => real(input, init))
      : real(input, init),
  )
}

const isPatch = (_: string, method: string) => method === 'PATCH'

function gate() {
  let open!: () => void
  const opened = new Promise<void>((resolve) => (open = resolve))
  return { open, opened }
}

const patches = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'PATCH')
    .map(([url, init]) => [url, JSON.parse(init!.body as string)])

const column = (label: string) =>
  screen.getByRole('region', { name: new RegExp(`^${label} \\d+$`) })
const cardsIn = (label: string) =>
  within(column(label))
    .queryAllByRole('link')
    .map((link) => link.textContent)
const card = (company: string) => screen.getByRole('link', { name: company }).closest('li')!
const moveButton = (company: string) =>
  screen.getByRole('button', { name: `Move Engineer at ${company}` })
const loaded = () => screen.findByRole('link', { name: 'Acme' })

function moveByMenu(company: string, status: string) {
  fireEvent.click(moveButton(company))
  fireEvent.click(screen.getByRole('menuitemradio', { name: status }))
}

const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key })

function dataTransfer(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return {
    setData: (type: string, value: string) => void (data[type] = value),
    getData: (type: string) => data[type] ?? '',
    get types() {
      return Object.keys(data)
    },
    dropEffect: 'none',
    effectAllowed: 'all',
  }
}

function drag(company: string, status: string) {
  const transfer = dataTransfer()
  fireEvent.dragStart(card(company), { dataTransfer: transfer })
  fireEvent.dragOver(column(status), { dataTransfer: transfer })
  return transfer
}

test('shows a column per status with its count, and cards with role and applied day', async () => {
  stubApi([acme, globex])
  renderApp('/board')
  await loaded()

  const headings = screen.getAllByRole('heading', { level: 3 }).map((each) => each.textContent)
  expect(headings).toEqual([
    'Wishlist 1',
    'Applied 1',
    'Interviewing 0',
    'Offer 0',
    'Rejected 0',
    'Ghosted 0',
  ])
  expect(within(card('Acme')).getByText('Engineer')).toBeTruthy()
  expect(card('Acme').textContent).toContain('Applied 3 Dec 2026')
  expect(card('Globex').textContent).toContain('No applied date')
  expect(screen.getByRole('link', { name: 'Board' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('link', { name: 'List' }).getAttribute('aria-current')).toBeNull()
})

test('the card menu moves only when an option is chosen, then focus follows the card', async () => {
  const fetchMock = stubApi([acme, globex])
  renderApp('/board')
  await loaded()

  moveButton('Globex').focus()
  fireEvent.click(moveButton('Globex'))
  expect(document.activeElement?.textContent).toBe('Wishlist')
  press('ArrowDown')
  press('ArrowDown')
  press('ArrowUp')
  expect(document.activeElement?.textContent).toBe('Applied')
  expect(patches(fetchMock)).toEqual([])

  fireEvent.click(document.activeElement!)
  expect(cardsIn('Applied')).toEqual(['Globex', 'Acme'])
  expect(screen.queryByRole('menu')).toBeNull()
  expect(document.activeElement).toBe(moveButton('Globex'))

  expect(await screen.findByText('Moved Globex to Applied.')).toBeTruthy()
  expect(patches(fetchMock)).toEqual([['/api/applications/2', { status: 'applied' }]])
  // The date the server filled in, with no reload.
  expect(card('Globex').textContent).toContain('Applied 5 Dec 2026')
  expect(cardsIn('Applied')).toEqual(['Globex', 'Acme'])
  expect(document.activeElement).toBe(moveButton('Globex'))
})

test('Escape closes the menu without moving, and so does choosing the current status', async () => {
  const fetchMock = stubApi([acme])
  renderApp('/board')
  await loaded()

  moveButton('Acme').focus()
  press('ArrowDown')
  press('Escape')
  expect(screen.queryByRole('menu')).toBeNull()
  expect(document.activeElement).toBe(moveButton('Acme'))

  moveByMenu('Acme', 'Applied')
  expect(patches(fetchMock)).toEqual([])
})

test('a failed move goes back with a readable error, and focus goes back with it', async () => {
  const fetchMock = stubApi([acme])
  const save = gate()
  intercept(fetchMock, isPatch, async () => {
    await save.opened
    throw new TypeError('Failed to fetch')
  })
  renderApp('/board')
  await loaded()

  moveButton('Acme').focus()
  moveByMenu('Acme', 'Offer')
  expect(cardsIn('Offer')).toEqual(['Acme'])

  save.open()
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain("Couldn't move Acme to Offer. Can't reach the API.")
  expect(cardsIn('Applied')).toEqual(['Acme'])
  expect(cardsIn('Offer')).toEqual([])
  expect(document.activeElement).toBe(moveButton('Acme'))

  fireEvent.click(within(alert).getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByRole('alert')).toBeNull()
})

test('a card cannot be moved again while its save is pending', async () => {
  const fetchMock = stubApi([acme])
  const save = gate()
  intercept(fetchMock, isPatch, async (real) => {
    await save.opened
    return real()
  })
  renderApp('/board')
  await loaded()

  moveByMenu('Acme', 'Interviewing')
  expect(within(card('Acme')).getByText('Saving…')).toBeTruthy()
  expect(card('Acme').getAttribute('draggable')).toBe('false')
  expect(moveButton('Acme').getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(moveButton('Acme'))
  expect(screen.queryByRole('menu')).toBeNull()
  fireEvent.drop(column('Offer'), {
    dataTransfer: dataTransfer({ 'application/x-job-card': '1' }),
  })
  expect(cardsIn('Interviewing')).toEqual(['Acme'])

  save.open()
  await screen.findByText('Moved Acme to Interviewing.')
  expect(patches(fetchMock)).toHaveLength(1)
  expect(card('Acme').getAttribute('draggable')).toBe('true')
})

test('a list requested before a move and answered after it does not undo the move', async () => {
  const fetchMock = stubApi([acme, globex])
  const list = gate()
  intercept(
    fetchMock,
    (input) => input.startsWith('/api/applications?q='),
    async (real) => {
      const stale = real()
      await list.opened
      return stale
    },
  )
  renderApp('/board')
  await loaded()

  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'e' } })
  moveByMenu('Acme', 'Offer')
  await screen.findByText('Moved Acme to Offer.')

  list.open()
  await screen.findByText('Showing 2 of 2')
  expect(cardsIn('Offer')).toEqual(['Acme'])
  expect(cardsIn('Applied')).toEqual([])
})

test('a save whose answer is lost shows what the server ended up with', async () => {
  const fetchMock = stubApi([acme])
  intercept(fetchMock, isPatch, async (real) => {
    await real()
    throw new TypeError('Failed to fetch')
  })
  renderApp('/board')
  await loaded()

  moveByMenu('Acme', 'Offer')
  await screen.findByRole('alert')
  await vi.waitFor(() => expect(cardsIn('Offer')).toEqual(['Acme']))
})

test('a card whose application is gone leaves the board', async () => {
  const fetchMock = stubApi([acme, globex])
  renderApp('/board')
  await loaded()
  await fetch('/api/applications/1', { method: 'DELETE' })

  moveByMenu('Acme', 'Offer')
  expect((await screen.findByRole('alert')).textContent).toContain('Application not found.')
  await vi.waitFor(() => expect(screen.queryByRole('link', { name: 'Acme' })).toBeNull())
  expect(patches(fetchMock)).toHaveLength(1)
})

test('a move that fails after leaving the board is reported on return', async () => {
  const fetchMock = stubApi([acme])
  const save = gate()
  intercept(fetchMock, isPatch, async () => {
    await save.opened
    throw new TypeError('Failed to fetch')
  })
  renderApp('/board')
  await loaded()

  moveByMenu('Acme', 'Offer')
  fireEvent.click(screen.getByRole('link', { name: 'List' }))
  await screen.findByRole('table')
  fireEvent.click(screen.getByRole('link', { name: 'Board' }))
  await loaded()
  expect(cardsIn('Offer')).toEqual(['Acme'])

  save.open()
  expect((await screen.findByRole('alert')).textContent).toContain("Couldn't move Acme to Offer.")
  expect(cardsIn('Applied')).toEqual(['Acme'])
})

test('dropping a card on another column, empty or not, moves it there', async () => {
  const fetchMock = stubApi([acme, globex])
  renderApp('/board')
  await loaded()

  const transfer = drag('Acme', 'Interviewing')
  expect(transfer.dropEffect).toBe('move')
  expect(column('Interviewing').hasAttribute('data-over')).toBe(true)
  fireEvent.drop(column('Interviewing'), { dataTransfer: transfer })

  expect(cardsIn('Interviewing')).toEqual(['Acme'])
  expect(column('Interviewing').hasAttribute('data-over')).toBe(false)
  await screen.findByText('Moved Acme to Interviewing.')
  expect(patches(fetchMock)).toEqual([['/api/applications/1', { status: 'interviewing' }]])

  const second = drag('Globex', 'Interviewing')
  // Onto a card in the column, not the column's own space.
  fireEvent.drop(card('Acme'), { dataTransfer: second })
  expect(cardsIn('Interviewing')).toEqual(['Globex', 'Acme'])
})

test('dropping a card on its own column does nothing', async () => {
  const fetchMock = stubApi([acme])
  renderApp('/board')
  await loaded()

  const transfer = drag('Acme', 'Applied')
  expect(transfer.dropEffect).toBe('none')
  expect(column('Applied').hasAttribute('data-over')).toBe(false)
  fireEvent.drop(column('Applied'), { dataTransfer: transfer })

  expect(patches(fetchMock)).toEqual([])
  expect(cardsIn('Applied')).toEqual(['Acme'])
})

test('text, links and files dragged in from elsewhere are refused', async () => {
  const fetchMock = stubApi([acme])
  renderApp('/board')
  await loaded()

  for (const type of ['text/plain', 'text/uri-list', 'Files']) {
    const transfer = dataTransfer({ [type]: '1' })
    // Cancelled, so the browser does not open what was dropped.
    expect(fireEvent.dragOver(column('Offer'), { dataTransfer: transfer })).toBe(false)
    expect(transfer.dropEffect).toBe('none')
    expect(column('Offer').hasAttribute('data-over')).toBe(false)
    expect(fireEvent.drop(column('Offer'), { dataTransfer: transfer })).toBe(false)
  }

  expect(patches(fetchMock)).toEqual([])
  expect(cardsIn('Applied')).toEqual(['Acme'])
})

test('switching between list and board keeps the search, status filter and sort', async () => {
  stubApi([acme, globex])
  renderApp('/?status=wishlist&q=e&sort=company')
  await screen.findByRole('table')

  fireEvent.click(screen.getByRole('link', { name: 'Board' }))
  expect(address()).toBe('/board?status=wishlist&q=e&sort=company')
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('e')
  // The list's status filter does not hide cards here.
  await loaded()
  expect(cardsIn('Applied')).toEqual(['Acme'])

  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'glo' } })
  await vi.waitFor(() => expect(screen.queryByRole('link', { name: 'Acme' })).toBeNull())
  expect(address()).toBe('/board?status=wishlist&q=glo&sort=company')

  fireEvent.click(screen.getByRole('link', { name: 'List' }))
  expect(address()).toBe('/?status=wishlist&q=glo&sort=company')
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('glo')
})

test('a card opens its page, and the way back returns to the board with its query', async () => {
  stubApi([acme, globex])
  renderApp('/board?q=acme&sort=company')
  await loaded()

  fireEvent.click(within(card('Acme')).getByText('Engineer'))
  expect(address()).toBe('/applications/1')
  const list = screen.getByRole('link', { name: 'List' })
  expect(list.getAttribute('href')).toBe('/?q=acme&sort=company')

  fireEvent.click(await screen.findByRole('link', { name: 'Back to board' }))
  expect(address()).toBe('/board?q=acme&sort=company')
})

test('an empty board offers to add the first application', async () => {
  stubApi()
  renderApp('/board')

  await screen.findByRole('heading', { name: 'No applications yet' })
  click('Add your first application')
  expect(screen.getByRole('dialog')).toBeTruthy()
})

test('says when nothing matches the search, and clears it', async () => {
  stubApi([acme])
  renderApp('/board?q=zzz')

  await screen.findByRole('heading', { name: 'Nothing matches' })
  click('Clear search')
  expect(await loaded()).toBeTruthy()
  expect(address()).toBe('/board')
})

test('a failed load can be retried', async () => {
  const fetchMock = stubApi([acme])
  const real = fetchMock.getMockImplementation() as Fetch
  fetchMock.mockImplementation(async () => {
    throw new TypeError('Failed to fetch')
  })
  renderApp('/board')
  expect((await screen.findByRole('alert')).textContent).toContain("Can't reach the API")

  fetchMock.mockImplementation(real)
  click('Retry')
  expect(await loaded()).toBeTruthy()
})
