import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { STATUS_INFO, STATUSES, type Status } from '../types'
import './StatusMenu.css'

interface Props {
  /** Names the application, for screen readers. */
  subject: string
  current: Status
  disabled: boolean
  onChoose: (status: Status) => void
}

/**
 * A menu, not a <select>: on Windows a select fires change on every arrow press, which would save
 * each status passed on the way. Here only Enter, Space or a click chooses.
 */
export function StatusMenu({ subject, current, disabled, onChoose }: Props) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  const items = () => Array.from(menu.current?.querySelectorAll('button') ?? [])

  useEffect(() => {
    if (!open) return
    // All the options, not only the focused one, which is as far as focus would scroll.
    menu.current?.scrollIntoView?.({ block: 'nearest' })
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!open) {
      if (disabled || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
      event.preventDefault()
      setOpen(true)
      return
    }
    // Tab leaves from the button, so focus goes on to whatever follows it.
    if (event.key === 'Tab') return close()
    if (event.key === 'Escape') {
      event.preventDefault()
      return close()
    }
    const all = items()
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    const next = {
      ArrowDown: (at + 1) % all.length,
      ArrowUp: (at - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    all[next].focus()
  }

  return (
    <div
      className="status-menu"
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="button button-small"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && setOpen(!open)}
      >
        Move <span aria-hidden="true">▾</span> <span className="visually-hidden">{subject}</span>
      </button>
      {open && (
        <div
          ref={menu}
          className="status-options"
          role="menu"
          aria-label={`Status of ${subject}`}
          // Keeps focus in the menu when the click lands between two options.
          onMouseDown={(event) => event.preventDefault()}
        >
          {STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              role="menuitemradio"
              aria-checked={status === current}
              tabIndex={-1}
              style={{ '--status-color': STATUS_INFO[status].color } as CSSProperties}
              onClick={() => {
                close()
                onChoose(status)
              }}
            >
              {STATUS_INFO[status].label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
