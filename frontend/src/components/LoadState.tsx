import type { ReactNode } from 'react'

export function Loading({ children }: { children: ReactNode }) {
  return (
    <p className="placeholder" role="status">
      {children}
    </p>
  )
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="error" role="alert">
      <p>{message}</p>
      <button type="button" className="button" onClick={onRetry}>
        Retry
      </button>
    </div>
  )
}
