import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { formatTime } from '../lib/format.js'

function CommandHint({ command }) {
  const [state, setState] = useState('idle')

  async function copy() {
    try {
      await navigator.clipboard.writeText(command)
      setState('copied')
    } catch {
      setState('failed')
    }
    setTimeout(() => setState('idle'), 1800)
  }

  return (
    <button
      type="button"
      onClick={copy}
      title="Copy command"
      className="mt-2 flex w-full items-start gap-2 rounded-md bg-slate-900 px-3 py-2 text-left text-slate-100 hover:bg-slate-800"
    >
      <code className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-xs">{command}</code>
      <span className="flex shrink-0 items-center gap-1 text-[11px] text-slate-400" aria-live="polite">
        {state === 'copied' ? <><Check className="size-3.5" aria-hidden /> Copied</>
          : state === 'failed' ? 'Copy failed'
          : <><Copy className="size-3.5" aria-hidden /> Copy</>}
      </span>
    </button>
  )
}

export default function RunbookChecklist({ steps, onToggle, pending, readOnly }) {
  const done = steps.filter((s) => s.completed).length
  return (
    <section className="card">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold">Runbook checklist</h2>
        <span className="text-xs tabular-nums text-slate-500">{done} / {steps.length} completed</span>
      </div>
      {readOnly && (
        <p className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500">
          This incident is resolved. Reopen it to change the checklist.
        </p>
      )}
      <ol className="divide-y divide-slate-100">
        {steps.map((step) => (
          <li key={step.stepOrder} className="px-4 py-3">
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={step.completed}
                disabled={readOnly || pending}
                onChange={() => onToggle(step.stepOrder, !step.completed)}
                className="mt-0.5 size-4 accent-emerald-600"
              />
              <span className="min-w-0 flex-1">
                <span className={`block break-words text-sm ${step.completed ? 'text-slate-500 line-through' : ''}`}>
                  <span className="mr-1.5 font-mono text-xs text-slate-400">{String(step.stepOrder).padStart(2, '0')}</span>
                  {step.instruction}
                </span>
                {step.completedAt && (
                  <span className="mt-0.5 block text-xs text-emerald-700">
                    Completed <time dateTime={step.completedAt}>{formatTime(step.completedAt)}</time>
                  </span>
                )}
              </span>
            </label>
            {step.commandHint && <div className="pl-7"><CommandHint command={step.commandHint} /></div>}
          </li>
        ))}
      </ol>
    </section>
  )
}
