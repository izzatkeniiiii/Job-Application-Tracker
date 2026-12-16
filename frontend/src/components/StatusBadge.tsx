import type { CSSProperties } from 'react'
import { STATUS_INFO, type Status } from '../types'
import './StatusBadge.css'

export function StatusBadge({ status }: { status: Status }) {
  const { label, color } = STATUS_INFO[status]
  return (
    <span className="status-badge" style={{ '--status-color': color } as CSSProperties}>
      {label}
    </span>
  )
}
