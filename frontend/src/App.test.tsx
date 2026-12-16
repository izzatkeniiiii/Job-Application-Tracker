import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderWithHealthResponse(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
  return fetchMock
}

test('shows loading, then "API: ok" when the health check succeeds', async () => {
  const fetchMock = renderWithHealthResponse(Response.json({ status: 'ok' }))

  expect(screen.getByText('Checking API…')).toBeTruthy()
  expect(await screen.findByText('API: ok')).toBeTruthy()
  expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.anything())
})

test('shows an error when the proxy answers 502', async () => {
  renderWithHealthResponse(new Response('', { status: 502 }))

  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('API: unavailable (HTTP 502)')
  expect(screen.queryByText('API: ok')).toBeNull()
})
