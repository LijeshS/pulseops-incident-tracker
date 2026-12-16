import { useState } from 'react'
import { api } from '../api/client.js'
import { useApp } from '../context/AppContext.js'
import { SEVERITIES } from '../lib/constants.js'
import Modal from './Modal.jsx'

export default function NewIncidentModal({ runbooks, onClose, onCreated }) {
  const { author, setAuthor } = useApp()
  const [form, setForm] = useState({
    title: '', service: '', severity: 'SEV-3', commander: author, author, runbookId: '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const update = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  function selectRunbook(e) {
    const runbook = runbooks.find((r) => r._id === e.target.value)
    setForm({
      ...form,
      runbookId: e.target.value,
      ...(runbook && { severity: runbook.severityDefault, service: form.service || runbook.service }),
    })
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const { runbookId, ...fields } = form
      const incident = await api.createIncident({ ...fields, ...(runbookId && { runbookId }) })
      if (!author.trim()) setAuthor(form.author.trim())
      onCreated(incident)
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  const label = 'block text-xs font-medium text-slate-700'
  return (
    <Modal title="Log New Incident" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className={label}>
          Title
          <input className="field mt-1" required minLength={3} maxLength={200} autoFocus
            value={form.title} onChange={update('title')} placeholder="Checkout requests returning 502" />
        </label>
        <label className={label}>
          Runbook (optional)
          <select className="field mt-1" value={form.runbookId} onChange={selectRunbook}>
            <option value="">No runbook</option>
            {runbooks.map((r) => (
              <option key={r._id} value={r._id}>{r.service}: {r.title}</option>
            ))}
          </select>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            Service
            <input className="field mt-1" required value={form.service} onChange={update('service')} placeholder="api-gateway" />
          </label>
          <label className={label}>
            Severity
            <select className="field mt-1" value={form.severity} onChange={update('severity')}>
              {SEVERITIES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className={label}>
            Commander
            <input className="field mt-1" required maxLength={120} value={form.commander} onChange={update('commander')} />
          </label>
          <label className={label}>
            Logged by
            <input className="field mt-1" required maxLength={120} value={form.author} onChange={update('author')} />
          </label>
        </div>
        {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Logging…' : 'Log incident'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
