import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, FileText } from 'lucide-react'
import { api } from '../api/client.js'
import PostmortemModal from '../components/PostmortemModal.jsx'
import RunbookChecklist from '../components/RunbookChecklist.jsx'
import SeverityBadge from '../components/SeverityBadge.jsx'
import StatusControls from '../components/StatusControls.jsx'
import StatusStepper from '../components/StatusStepper.jsx'
import Timeline from '../components/Timeline.jsx'
import { useApp } from '../context/AppContext.js'

function IncidentDetail({ id }) {
  const { requireAuthor, showError, clearError } = useApp()
  const [incident, setIncident] = useState(null)
  const [failed, setFailed] = useState(false)
  const [pending, setPending] = useState(false)
  const [postmortem, setPostmortem] = useState(null)

  const load = useCallback(
    () =>
      api.getIncident(id).then(
        (loaded) => {
          setIncident(loaded)
          setFailed(false)
        },
        (err) => {
          setFailed(true)
          showError(err)
        },
      ),
    [id, showError],
  )

  useEffect(() => {
    load()
  }, [load])

  /** Runs a mutation. On a 409 someone else got there first, so reload to show their state. */
  async function mutate(action) {
    clearError()
    setPending(true)
    try {
      await action()
      return true
    } catch (err) {
      if (err.status === 409) await load()
      showError(err)
      return false
    } finally {
      setPending(false)
    }
  }

  const changeStatus = (body) => mutate(async () => setIncident(await api.changeStatus(id, body)))

  function toggleStep(stepOrder, completed) {
    const author = requireAuthor()
    if (author) mutate(async () => setIncident(await api.setStep(id, stepOrder, { completed, author })))
  }

  const addNote = (body) =>
    mutate(async () => {
      const entry = await api.addNote(id, body)
      setIncident((current) => ({ ...current, timeline: [...current.timeline, entry] }))
    })

  const exportPostmortem = () => mutate(async () => setPostmortem(await api.getPostmortem(id)))

  const back = (
    <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900">
      <ArrowLeft className="size-4" aria-hidden /> All incidents
    </Link>
  )

  if (!incident) {
    return (
      <div className="space-y-4">
        {back}
        <div className="card px-4 py-10 text-center text-sm text-slate-500">
          {failed ? (
            <>
              This incident could not be loaded.{' '}
              <button type="button" className="font-medium text-slate-900 underline" onClick={() => { clearError(); load() }}>Try again</button>
            </>
          ) : 'Loading incident…'}
        </div>
      </div>
    )
  }

  const resolved = incident.status === 'Resolved'
  return (
    <div className="space-y-5">
      {back}

      <header className="card p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-medium text-slate-500">{incident.incidentCode}</span>
          <SeverityBadge severity={incident.severity} />
        </div>
        <h1 className="mt-2 break-words text-xl font-semibold tracking-tight">{incident.title}</h1>
        <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div className="flex gap-1.5"><dt className="text-slate-500">Service</dt><dd className="font-mono">{incident.service}</dd></div>
          <div className="flex gap-1.5"><dt className="text-slate-500">Commander</dt><dd>{incident.commander}</dd></div>
        </dl>
        <div className="mt-5 max-w-2xl"><StatusStepper incident={incident} /></div>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-5">
          <StatusControls key={incident.status} incident={incident} onSubmit={changeStatus} pending={pending} />
          {incident.rootCause && (
            <section className="card p-4">
              <h2 className="text-sm font-semibold">Root cause</h2>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-600">{incident.rootCause}</p>
            </section>
          )}
          {incident.checklistProgress.length > 0 ? (
            <RunbookChecklist steps={incident.checklistProgress} onToggle={toggleStep} pending={pending} readOnly={resolved} />
          ) : (
            <p className="card px-4 py-6 text-center text-sm text-slate-500">No runbook is attached to this incident.</p>
          )}
        </div>

        <div className="min-w-0 space-y-3">
          <button type="button" className="btn w-full" disabled={!resolved || pending} onClick={exportPostmortem}>
            <FileText className="size-4" aria-hidden /> Export Post-Mortem
          </button>
          {!resolved && <p className="text-center text-xs text-slate-500">Available once the incident is resolved.</p>}
          <Timeline entries={incident.timeline} onAddNote={addNote} />
        </div>
      </div>

      {postmortem !== null && (
        <PostmortemModal incidentCode={incident.incidentCode} markdown={postmortem} onClose={() => setPostmortem(null)} />
      )}
    </div>
  )
}

export default function IncidentDetailPage() {
  const { id } = useParams()
  return <IncidentDetail key={id} id={id} />
}
