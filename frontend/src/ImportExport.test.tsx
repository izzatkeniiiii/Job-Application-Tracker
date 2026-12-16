import { fireEvent, screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { application, stubApi } from './test/fakeApi'
import { click, renderApp } from './test/renderApp'
import type { ImportReport } from './types'

const acme = application({ id: 1, company: 'Acme' })

const reportOf = (report: Partial<ImportReport>): ImportReport => ({
  added: 0,
  skipped: 0,
  rejected: [],
  ...report,
})

/**
 * The fake API, plus the two CSV routes. `answer` answers each import, and may create
 * applications through `api` as the real import would.
 */
function stubCsv(
  answer: (api: ReturnType<typeof stubApi>) => Response | Promise<Response>,
  exported = () => new Response(''),
) {
  const api = stubApi([acme])
  const sent: File[] = []
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    if (input === '/api/export.csv') return exported()
    if (input !== '/api/import') return api(input, init)
    sent.push((init!.body as FormData).get('file') as File)
    return answer(api)
  })
  vi.stubGlobal('fetch', fetchMock)
  return sent
}

const dialog = () => within(screen.getByRole('dialog'))

async function openImport() {
  renderApp()
  await screen.findByRole('link', { name: 'Acme' })
  click('Import CSV')
}

function choose(text: string) {
  const file = new File([text], 'jobs.csv', { type: 'text/csv' })
  fireEvent.change(dialog().getByLabelText('CSV file'), { target: { files: [file] } })
}

const submit = () => fireEvent.click(dialog().getByRole('button', { name: /^Import/ }))

test('the import dialog states the columns and the date format', async () => {
  stubCsv(() => Response.json(reportOf({})))
  await openImport()

  const text = screen.getByRole('dialog').textContent
  expect(text).toContain(
    'company, role, location, job_url, status, applied_date, salary_range, contact, notes',
  )
  expect(text).toContain('YYYY-MM-DD')
})

test('after an import it reports each count and rejected row, and the page refreshes', async () => {
  const sent = stubCsv(async (api) => {
    await api('/api/applications', {
      method: 'POST',
      body: JSON.stringify({ company: 'Globex', role: 'Designer', status: 'offer' }),
    })
    return Response.json(
      reportOf({ added: 1, skipped: 2, rejected: [{ row: 5, reason: 'role is required' }] }),
    )
  })
  await openImport()

  choose('company,role\n')
  submit()

  const counts = await dialog().findByRole('status')
  expect(within(counts).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    '1 added',
    '2 skipped as duplicates',
    '1 rejected',
  ])
  expect(dialog().getByRole('row', { name: '5 role is required' })).toBeTruthy()
  expect(await sent[0].text()).toBe('company,role\n')

  click('Done')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(await screen.findByRole('link', { name: 'Globex' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Total 2' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Offer 1' })).toBeTruthy()
})

test('the upcoming panel is fetched again after an import', async () => {
  stubCsv(() => Response.json(reportOf({ added: 1 })))
  await openImport()
  const fetchMock = vi.mocked(fetch)
  const panelRequests = () =>
    fetchMock.mock.calls.filter(([url]) => url === '/api/interviews/upcoming').length
  const before = panelRequests()

  choose('company,role\n')
  submit()

  await vi.waitFor(() => expect(panelRequests()).toBe(before + 1))
})

test('a file the API cannot read shows its message and keeps the dialog ready', async () => {
  stubCsv(() => Response.json({ detail: 'The first row has no role column' }, { status: 422 }))
  await openImport()

  choose('company\n')
  submit()

  expect((await dialog().findByRole('alert')).textContent).toBe('The first row has no role column.')
  expect(dialog().getByLabelText('CSV file')).toBeTruthy()
  expect(dialog().getByRole('button', { name: 'Import' })).toBeTruthy()
})

test('pressing Import without a file asks for one and sends nothing', async () => {
  const sent = stubCsv(() => Response.json(reportOf({})))
  await openImport()

  submit()

  expect(dialog().getByRole('alert').textContent).toBe('Choose a CSV file first.')
  expect(sent).toHaveLength(0)
})

test('pressing Import twice sends the file once, and the dialog waits for it', async () => {
  let finish: (response: Response) => void
  const sent = stubCsv(() => new Promise((resolve) => (finish = resolve)))
  await openImport()

  choose('company,role\n')
  submit()
  submit()

  await vi.waitFor(() => expect(sent).toHaveLength(1))
  const cancel = dialog().getByRole('button', { name: 'Cancel' }) as HTMLButtonElement
  expect(cancel.disabled).toBe(true)
  expect(dialog().getByRole('button', { name: 'Importing…' })).toBeTruthy()

  finish!(Response.json(reportOf({ added: 1 })))
  await dialog().findByRole('button', { name: 'Done' })
  expect(sent).toHaveLength(1)
})

/** What reached the browser's downloads. jsdom has neither object URLs nor downloads. */
function watchDownloads() {
  const downloads: string[] = []
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: () => 'blob:csv',
      revokeObjectURL: () => {},
    }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    if (this.download) downloads.push(this.download)
  })
  return downloads
}

test('Export all downloads the file under the name the API gives it', async () => {
  stubCsv(
    () => Response.json(reportOf({})),
    () =>
      new Response('company,role\n', {
        headers: {
          'Content-Disposition': 'attachment; filename="job-applications-2026-12-16.csv"',
        },
      }),
  )
  const downloads = watchDownloads()
  renderApp()
  await screen.findByRole('link', { name: 'Acme' })

  click('Export all')

  expect(await screen.findByText('Downloaded job-applications-2026-12-16.csv.')).toBeTruthy()
  expect(downloads).toEqual(['job-applications-2026-12-16.csv'])
})

test('Export all with the backend down shows an error and downloads nothing', async () => {
  // What the Vite proxy answers when nothing is listening.
  stubCsv(
    () => Response.json(reportOf({})),
    () => new Response(null, { status: 502 }),
  )
  const downloads = watchDownloads()
  renderApp()
  await screen.findByRole('link', { name: 'Acme' })

  click('Export all')

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain("Export failed. Can't reach the API.")
  expect(downloads).toEqual([])
})
