import { useEffect, useState } from 'react'
import { ApiError } from '../api'

export type LoadState<T> =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; data: T }

/**
 * Runs `load` on mount and again when it changes or `reload` is called, so pass a stable function.
 * The last answer stays in place while the next one loads.
 */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<LoadState<T>>({ kind: 'loading' })
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).then(
      (data) => {
        // A newer request has replaced this one, so its answer must not land.
        if (!controller.signal.aborted) setState({ kind: 'ready', data })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        const message = error instanceof ApiError ? error.message : String(error)
        setState({ kind: 'error', message })
      },
    )
    return () => controller.abort()
  }, [load, version])

  const reload = () => setVersion((current) => current + 1)
  const retry = () => {
    setState({ kind: 'loading' })
    reload()
  }

  return { state, reload, retry }
}
