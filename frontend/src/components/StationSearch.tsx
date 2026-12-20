import { useId, useState } from 'react'
import { STATIONS } from '../lib/stations'

interface Props {
  value: string
  disabled: boolean
  onChange: (value: string) => void
}

export function StationSearch({ value, disabled, onChange }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const query = value.trim().toLowerCase()
  const matches = query.length >= 2
    ? STATIONS.filter(s => `${s.code} ${s.name} ${s.aliases}`.toLowerCase().includes(query))
      .sort((a, b) => Number(b.code.toLowerCase() === query) - Number(a.code.toLowerCase() === query))
      .slice(0, 8)
    : []
  const selected = STATIONS.find(s => s.code === value.trim().toUpperCase())

  return (
    <div className="station-search">
      <label htmlFor={id}>Interchange station name or code</label>
      <input
        id={id}
        value={value}
        disabled={disabled}
        onChange={e => { onChange(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onKeyDown={e => {
          if (e.key === 'Escape') setOpen(false)
          if (e.key === 'Enter' && open && matches.length > 0) {
            e.preventDefault()
            onChange(matches[0].code)
            setOpen(false)
          }
        }}
        placeholder="Search Indore, Delhi, INDB…"
        autoComplete="off"
        maxLength={60}
        aria-describedby={`${id}-hint`}
        required
      />
      <p id={`${id}-hint`} className="muted small">
        {selected ? `${selected.name} (${selected.code}). ` : ''}
        Search common stations by name or select a suggestion. Other stations: enter their exact code.
      </p>
      {open && !disabled && matches.length > 0 && (
        <ul className="station-suggestions" aria-label="Station suggestions">
          {matches.map(s => (
            <li key={s.code}>
              <button type="button" onClick={() => { onChange(s.code); setOpen(false) }}>
                {s.name} <strong>({s.code})</strong>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && query.length >= 2 && matches.length === 0 && (
        <p className="muted small" role="status">No match in the common-station list. You can still enter an exact station code.</p>
      )}
    </div>
  )
}
