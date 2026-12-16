import { useCallback, useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { api } from '../api/client.js'
import SeverityBadge from '../components/SeverityBadge.jsx'
import { useApp } from '../context/AppContext.js'
import { SEVERITIES } from '../lib/constants.js'

let nextKey = 0
const newStep = () => ({ key: (nextKey += 1), instruction: '', commandHint: '' })
const emptyForm = () => ({ title: '', service: '', severityDefault: 'SEV-3', steps: [newStep()] })

function RunbookForm({ onCreated }) {
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value })
  const updateStep = (key, field) => (e) =>
    setForm({ ...form, steps: form.steps.map((s) => (s.key === key ? { ...s, [field]: e.target.value } : s)) })

  async function submit(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const created = await api.createRunbook({
        ...form,
        steps: form.steps.map(({ instruction, commandHint }, index) => ({
          stepOrder: index + 1,
          instruction,
          commandHint: commandHint.trim(),
        })),
      })
      setForm(emptyForm())
      onCreated(created)
    } catch (err) {
      setError(err.message)
    }
    setSaving(false)
  }

  const label = 'block text-xs font-medium text-slate-700'
  return (
    <form onSubmit={submit} className="card space-y-4 p-4" aria-labelledby="new-runbook">
      <h2 id="new-runbook" className="text-sm font-semibold">Create a runbook</h2>
      <label className={label}>
        Title
        <input className="field mt-1" required minLength={3} maxLength={160} value={form.title} onChange={update('title')} placeholder="Redis: memory pressure" />
      </label>
      <div className="grid grid-cols-[1fr_8rem] gap-3">
        <label className={label}>
          Service
          <input className="field mt-1" required value={form.service} onChange={update('service')} placeholder="redis-cache" />
        </label>
        <label className={label}>
          Default severity
          <select className="field mt-1" value={form.severityDefault} onChange={update('severityDefault')}>
            {SEVERITIES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="space-y-3">
        <legend className={label}>Steps</legend>
        {form.steps.map((step, index) => (
          <div key={step.key} className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-slate-500">Step {index + 1}</span>
              <button type="button" aria-label={`Remove step ${index + 1}`} disabled={form.steps.length === 1}
                onClick={() => setForm({ ...form, steps: form.steps.filter((s) => s.key !== step.key) })}
                className="rounded-md p-1 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-30">
                <Trash2 className="size-4" />
              </button>
            </div>
            <textarea className="field" rows={2} required maxLength={1000} aria-label={`Step ${index + 1} instruction`}
              value={step.instruction} onChange={updateStep(step.key, 'instruction')} placeholder="Instruction" />
            <input className="field font-mono !text-xs" maxLength={2000} aria-label={`Step ${index + 1} command hint`}
              value={step.commandHint} onChange={updateStep(step.key, 'commandHint')} placeholder="Command hint (optional)" />
          </div>
        ))}
        <button type="button" className="btn w-full" onClick={() => setForm({ ...form, steps: [...form.steps, newStep()] })}>
          <Plus className="size-4" aria-hidden /> Add step
        </button>
      </fieldset>
      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <button type="submit" className="btn-primary w-full" disabled={saving}>
        {saving ? 'Creating…' : 'Create runbook'}
      </button>
    </form>
  )
}

export default function RunbooksPage() {
  const { showError, clearError } = useApp()
  const [runbooks, setRunbooks] = useState(null)
  const [failed, setFailed] = useState(false)
  const [service, setService] = useState('')

  const load = useCallback(
    () =>
      api.listRunbooks().then(
        (items) => {
          setRunbooks(items)
          setFailed(false)
        },
        (err) => {
          setFailed(true)
          showError(err)
        },
      ),
    [showError],
  )

  useEffect(() => {
    load()
  }, [load])

  const all = runbooks ?? []
  const services = [...new Set(all.map((r) => r.service))].sort()
  const shown = service ? [service] : services

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-xl font-semibold tracking-tight">Runbooks Library</h1>
          <select className="field !w-52" aria-label="Filter by service" value={service} onChange={(e) => setService(e.target.value)}>
            <option value="">All services</option>
            {services.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>

        {all.length === 0 && (
          <div className="card px-4 py-10 text-center text-sm text-slate-500">
            {runbooks !== null ? 'No runbooks yet. Create the first one using the form.'
              : failed ? (
                <>
                  Runbooks could not be loaded.{' '}
                  <button type="button" className="font-medium text-slate-900 underline" onClick={() => { clearError(); load() }}>Try again</button>
                </>
              ) : 'Loading runbooks…'}
          </div>
        )}

        {shown.map((name) => (
          <section key={name}>
            <h2 className="mb-2 font-mono text-xs font-medium text-slate-500">{name}</h2>
            <div className="space-y-2">
              {all.filter((r) => r.service === name).map((r) => (
                <details key={r._id} className="card">
                  <summary className="flex cursor-pointer items-center gap-3 px-4 py-3">
                    <span className="min-w-0 flex-1 break-words text-sm font-medium">{r.title}</span>
                    <span className="shrink-0 text-xs text-slate-500">{r.steps.length} {r.steps.length === 1 ? 'step' : 'steps'}</span>
                    <SeverityBadge severity={r.severityDefault} />
                  </summary>
                  <ol className="space-y-3 border-t border-slate-100 px-4 py-3">
                    {r.steps.map((step) => (
                      <li key={step.stepOrder} className="text-sm">
                        <span className="mr-2 font-mono text-xs text-slate-400">{String(step.stepOrder).padStart(2, '0')}</span>
                        {step.instruction}
                        {step.commandHint && (
                          <code className="mt-1 block whitespace-pre-wrap break-words rounded-md bg-slate-100 px-3 py-2 font-mono text-xs">{step.commandHint}</code>
                        )}
                      </li>
                    ))}
                  </ol>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>

      <RunbookForm
        onCreated={(created) => {
          setRunbooks((current) => [created, ...(current ?? [])])
          setService('')
        }}
      />
    </div>
  )
}
