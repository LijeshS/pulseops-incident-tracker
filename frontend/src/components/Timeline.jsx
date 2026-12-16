import { useState } from 'react'
import { useApp } from '../context/AppContext.js'
import { formatTime } from '../lib/format.js'

const labels = {
  INCIDENT_CREATED: 'Incident logged',
  STATUS_CHANGED: 'Status changed',
  FIELDS_UPDATED: 'Details updated',
  RUNBOOK_ATTACHED: 'Runbook attached',
  STEP_COMPLETED: 'Step completed',
  STEP_REOPENED: 'Step unchecked',
  NOTE_ADDED: 'Investigation note',
}

export default function Timeline({ entries, onAddNote }) {
  const { requireAuthor } = useApp()
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const sorted = [...entries].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))

  async function submit(e) {
    e.preventDefault()
    const author = requireAuthor()
    if (!author || !note.trim()) return
    setSaving(true)
    if (await onAddNote({ note: note.trim(), author })) setNote('')
    setSaving(false)
  }

  return (
    <section className="card">
      <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">Timeline</h2>
      <ol className="space-y-4 p-4">
        {sorted.map((entry, index) => (
          <li key={`${entry.timestamp}-${index}`} className="border-l-2 border-slate-200 pl-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="text-xs font-medium text-slate-800">{labels[entry.action] ?? entry.action}</span>
              <time className="text-xs tabular-nums text-slate-400" dateTime={entry.timestamp}>{formatTime(entry.timestamp)}</time>
            </div>
            {entry.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-600">{entry.note}</p>}
            <p className="mt-0.5 text-xs text-slate-400">{entry.author}</p>
          </li>
        ))}
      </ol>
      <form onSubmit={submit} className="border-t border-slate-200 p-4">
        <label className="block text-xs font-medium text-slate-700">
          Add Investigation Note
          <textarea className="field mt-1" rows={3} maxLength={5000} value={note}
            onChange={(e) => setNote(e.target.value)} placeholder="What did you observe or try?" />
        </label>
        <button type="submit" className="btn mt-2" disabled={saving || !note.trim()}>
          {saving ? 'Adding…' : 'Add note'}
        </button>
      </form>
    </section>
  )
}
