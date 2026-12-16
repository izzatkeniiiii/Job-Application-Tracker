import type { CSSProperties } from 'react'
import { STATUS_INFO, STATUSES, type Stats, type Status } from '../types'
import './SummaryBar.css'

interface Props {
  stats: Stats
  /** The statuses the list is filtered to. Empty means every status. */
  selected: Status[]
  onSelect: (selected: Status[]) => void
}

export function SummaryBar({ stats, selected, onSelect }: Props) {
  const tiles = [
    { key: 'total', label: 'Total', count: stats.total, color: 'var(--color-text)', status: [] },
    ...STATUSES.map((status) => ({
      key: status,
      label: STATUS_INFO[status].label,
      count: stats.by_status[status],
      color: STATUS_INFO[status].color,
      status: [status],
    })),
  ]

  return (
    <ul className="summary-bar" aria-label="Show applications by status">
      {tiles.map((tile) => (
        <li key={tile.key}>
          <button
            type="button"
            className="summary-tile"
            style={{ '--status-color': tile.color } as CSSProperties}
            aria-pressed={selected.join() === tile.status.join()}
            onClick={() => onSelect(tile.status)}
          >
            <span className="summary-label">{tile.label}</span>{' '}
            <span className="summary-count">{tile.count}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
