import { useState } from 'react'
import { useApp } from '../context/AppContext.js'
import { TRANSITIONS } from '../lib/constants.js'

function labelFor(from, to) {
  if (from === 'Resolved') return 'Reopen incident'
  if (to === 'Resolved') return 'Resolve incident'
  if (to === 'Mitigated') return 'Mark as mitigated'
  return from === 'Mitigated' ? 'Back to investigating' : 'Start investigating'
}

export default function StatusControls({ incident, onSubmit, pending }) {
  const { requireAuthor } = useApp()
  const [target, setTarget] = useState(null)
  const [note, setNote] = useState('')
  const [rootCause, setRootCause] = useState('')

  const reopening = incident.status === 'Resolved'
  const resolving = target === 'Resolved'
  const incomplete = (resolving && !rootCause.trim()) || (reopening && !note.trim())

  function choose(to) {
    setTarget(to)
    setNote('')
    setRootCause(incident.rootCause ?? '')
  }

  async function submit(e) {
    e.preventDefault()
    const author = requireAuthor()
    if (!author || incomplete) return
    const ok = await onSubmit({
      status: target,
      author,
      ...(note.trim() && { note: note.trim() }),
      ...(resolving && { rootCause: rootCause.trim() }),
    })
    if (ok) setTarget(null)
  }

  return (
    <section className="card p-4">
      <h2 className="text-sm font-semibold">Next action</h2>
      {!target ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {TRANSITIONS[incident.status].map((to, index) => (
            <button key={to} type="button" className={index === 0 ? 'btn-primary' : 'btn'} onClick={() => choose(to)}>
              {labelFor(incident.status, to)}
            </button>
          ))}
        </div>
      ) : (
        <form onSubmit={submit} className="mt-3 space-y-3">
          <p className="text-sm text-slate-600">
            {incident.status} → <span className="font-medium text-slate-900">{target}</span>
          </p>
          {resolving && (
            <label className="block text-xs font-medium text-slate-700">
              Root cause (required)
              <textarea className="field mt-1" rows={4} required autoFocus maxLength={10000}
                value={rootCause} onChange={(e) => setRootCause(e.target.value)}
                placeholder="What broke, and why" />
            </label>
          )}
          <label className="block text-xs font-medium text-slate-700">
            {reopening ? 'Regression note (required)' : 'Note (optional)'}
            <textarea className="field mt-1" rows={3} required={reopening} autoFocus={!resolving} maxLength={4900}
              value={note} onChange={(e) => setNote(e.target.value)}
              placeholder={reopening ? 'What shows the problem is back' : ''} />
          </label>
          {reopening && (
            <p className="text-xs text-slate-500">
              Reopening clears the current root cause. It stays in the timeline, and a new one is required to resolve again.
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" className="btn-primary" disabled={pending || incomplete}>
              {labelFor(incident.status, target)}
            </button>
            <button type="button" className="btn" disabled={pending} onClick={() => setTarget(null)}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  )
}
