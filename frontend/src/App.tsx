import { useEffect, useState } from 'react'
import { Route, Routes } from 'react-router'

type Health =
  | { state: 'loading' }
  | { state: 'ok' }
  | { state: 'error'; reason: string }

async function checkHealth(): Promise<void> {
  // The timeout covers a backend that holds the connection open and never answers.
  const response = await fetch('/api/health', { signal: AbortSignal.timeout(5000) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const body = (await response.json()) as { status?: unknown } | null
  if (body?.status !== 'ok') throw new Error('unexpected response')
}

function HealthStatus() {
  const [health, setHealth] = useState<Health>({ state: 'loading' })

  useEffect(() => {
    let ignore = false
    checkHealth().then(
      () => {
        if (!ignore) setHealth({ state: 'ok' })
      },
      (error: unknown) => {
        const reason = error instanceof Error ? error.message : String(error)
        if (!ignore) setHealth({ state: 'error', reason })
      },
    )
    return () => {
      ignore = true
    }
  }, [])

  switch (health.state) {
    case 'loading':
      return <p role="status">Checking API…</p>
    case 'ok':
      return <p role="status">API: ok</p>
    case 'error':
      return (
        <div className="error" role="alert">
          <p>API: unavailable ({health.reason})</p>
          <p>
            Start the backend with <code>uv run job-application-tracker</code>, then reload this
            page.
          </p>
        </div>
      )
  }
}

export default function App() {
  return (
    <>
      <header>
        <h1>Job Application Tracker</h1>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<HealthStatus />} />
        </Routes>
      </main>
    </>
  )
}
