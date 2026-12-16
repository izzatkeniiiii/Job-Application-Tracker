import type { Ref } from 'react'
import './SearchBox.css'

interface Props {
  value: string
  onChange: (q: string) => void
  inputRef: Ref<HTMLInputElement>
}

/** The list and the board search the same way, with the text in the URL. */
export function SearchBox({ value, onChange, inputRef }: Props) {
  return (
    <label className="search">
      <span>Search company or role</span>
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}
