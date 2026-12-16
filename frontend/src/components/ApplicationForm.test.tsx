import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { application } from '../test/fakeApi'
import { ApplicationForm } from './ApplicationForm'

/** Matches from the start, so a required field's marker does not matter. */
const input = (label: string) => screen.getByLabelText(new RegExp(`^${label}`)) as HTMLInputElement

function type(label: string, value: string) {
  fireEvent.change(input(label), { target: { value } })
}

function renderForm() {
  const onSaved = vi.fn()
  render(<ApplicationForm onCancel={vi.fn()} onSaved={onSaved} />)
  return onSaved
}

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

const errorOf = (element: HTMLElement) =>
  document.getElementById(element.getAttribute('aria-describedby') ?? '')?.textContent

test('shows the errors from a 422 under their fields and keeps what was typed', async () => {
  // The shape FastAPI sends for these two rules.
  const detail = [
    {
      type: 'string_too_short',
      loc: ['body', 'company'],
      msg: 'String should have at least 1 character',
    },
    {
      type: 'value_error',
      loc: ['body', 'job_url'],
      msg: 'Value error, must start with http:// or https://',
    },
  ]
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ detail }, { status: 422 })))
  const onSaved = renderForm()
  type('Role', 'Engineer')
  type('Job URL', 'acme.example/jobs')

  save()

  expect(await screen.findByText('This field is required.')).toBeTruthy()
  expect(errorOf(input('Company'))).toBe('This field is required.')
  expect(errorOf(input('Job URL'))).toBe('Must start with http:// or https://.')
  // The focus moves in an effect, which can run after the message is already on screen.
  await vi.waitFor(() => expect(document.activeElement).toBe(input('Company')))
  expect(input('Job URL').value).toBe('acme.example/jobs')
  expect(input('Role').value).toBe('Engineer')
  expect(onSaved).not.toHaveBeenCalled()
})

test('sends empty optional fields as null, which the API accepts', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(Response.json(application({ company: 'Acme' }), { status: 201 }))
  vi.stubGlobal('fetch', fetchMock)
  const onSaved = renderForm()
  type('Company', 'Acme')
  type('Role', 'Engineer')

  save()

  await vi.waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
    company: 'Acme',
    role: 'Engineer',
    status: 'wishlist',
    location: null,
    job_url: null,
    applied_date: null,
    salary_range: null,
    contact: null,
    notes: null,
  })
})

test('submits once when Save is pressed twice', async () => {
  const fetchMock = vi.fn().mockReturnValue(new Promise(() => {}))
  vi.stubGlobal('fetch', fetchMock)
  renderForm()

  save()
  fireEvent.click(await screen.findByRole('button', { name: 'Saving…' }))

  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('keeps the typed values and says why when the API cannot be reached', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  renderForm()
  type('Company', 'Acme')

  save()

  expect((await screen.findByRole('alert')).textContent).toContain("Can't reach the API")
  expect(input('Company').value).toBe('Acme')
})
