import { useEffect, useState } from 'react'
import { MapPin, LocateFixed } from 'lucide-react'
import { searchLocations } from '../api/client.js'

/* ---------------- From / To place search ---------------- */

export default function LocationPicker({ label, value, onChange, myLocation, idKey }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const id = `loc-${(idKey || label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

  useEffect(() => {
    if (!open) return
    let alive = true
    setLoading(true)
    const t = setTimeout(() => {
      searchLocations(q, myLocation).then((r) => { if (alive) { setResults(r); setLoading(false) } })
    }, q.trim().length >= 3 ? 450 : 0) // debounce OpenStreetMap search
    return () => { alive = false; clearTimeout(t) }
  }, [q, open])

  const pick = (loc) => { onChange(loc); setQ(''); setOpen(false) }

  if (value && !open) {
    return (
      <div>
        <span className="text-sm font-semibold text-slate-800">{label}</span>
        <button type="button" onClick={() => setOpen(true)} className="mt-1 flex min-h-12 w-full items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-left text-base">
          <MapPin size={18} className="shrink-0 text-brand-700" aria-hidden />
          <span className="min-w-0 flex-1 break-words font-semibold text-slate-900">{value.name}</span>
          <span className="text-sm text-brand-800">Change</span>
        </button>
      </div>
    )
  }

  return (
    <div className="relative">
      <label htmlFor={id} className="text-sm font-semibold text-slate-800">{label}</label>
      <input id={id} value={q} autoComplete="off" onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true) }}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        placeholder="Search a place, street or landmark" role="combobox" aria-expanded={open} aria-controls={`${id}-list`}
        className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base" />
      {open && (
        <ul id={`${id}-list`} role="listbox" className="no-glass absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl bg-white p-1 shadow-xl ring-1 ring-slate-200">
          <li role="option" aria-selected={false}>
            <button type="button" onClick={() => pick(myLocation)} className="flex min-h-12 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-brand-800 hover:bg-brand-50">
              <LocateFixed size={16} aria-hidden /> {myLocation.name}
            </button>
          </li>
          {results.map((r) => (
            <li key={r.id} role="option" aria-selected={value?.id === r.id}>
              <button type="button" onClick={() => pick(r)} className="flex min-h-12 w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm hover:bg-slate-50">
                <MapPin size={16} className="shrink-0 text-slate-500" aria-hidden />
                <span className="min-w-0">
                  <span className="block break-words font-semibold text-slate-900">{r.name}</span>
                  <span className="block break-words text-xs text-slate-500">{r.source === 'local' ? r.detail : `${r.detail}, ${r.source}`}</span>
                </span>
              </button>
            </li>
          ))}
          {loading && <li className="px-3 py-2 text-sm text-slate-500">Searching</li>}
          {!loading && q.trim().length >= 3 && results.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No matches. Try a street or landmark name.</li>}
          <li>
            <button type="button" onClick={() => setOpen(false)} className="min-h-10 w-full rounded-lg text-xs font-semibold text-slate-500 hover:bg-slate-50">Close</button>
          </li>
        </ul>
      )}
    </div>
  )
}
