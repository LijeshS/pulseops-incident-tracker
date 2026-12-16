import { Check, Minus } from 'lucide-react'
import { STATUSES } from '../lib/constants.js'

function stageState(stage, index, incident) {
  const current = STATUSES.indexOf(incident.status)
  if (index > current) return 'upcoming'
  // Investigating -> Resolved is legal, so Mitigated may never have happened.
  if (stage === 'Mitigated' && incident.status === 'Resolved' && !incident.mitigatedAt) return 'skipped'
  if (index < current || incident.status === 'Resolved') return 'done'
  return 'current'
}

const circle = {
  done: 'border-emerald-600 bg-emerald-600 text-white',
  current: 'border-slate-900 bg-slate-900 text-white ring-4 ring-slate-200',
  skipped: 'border-dashed border-slate-300 bg-white text-slate-400',
  upcoming: 'border-slate-300 bg-white text-slate-400',
}

export default function StatusStepper({ incident }) {
  return (
    <ol className="flex w-full" aria-label="Incident lifecycle">
      {STATUSES.map((stage, index) => {
        const state = stageState(stage, index, incident)
        return (
          <li
            key={stage}
            aria-current={stage === incident.status ? 'step' : undefined}
            data-state={state}
            className="relative flex flex-1 flex-col items-center gap-1.5 text-center"
          >
            {index > 0 && (
              <span
                aria-hidden
                className={`absolute right-1/2 top-3.5 h-0.5 w-full ${state === 'upcoming' ? 'bg-slate-200' : 'bg-emerald-600'}`}
              />
            )}
            <span className={`relative z-[1] flex size-7 items-center justify-center rounded-full border-2 text-xs font-semibold ${circle[state]}`}>
              {state === 'done' ? <Check className="size-4" aria-hidden /> : state === 'skipped' ? <Minus className="size-4" aria-hidden /> : index + 1}
            </span>
            <span className={`text-[11px] sm:text-xs ${state === 'upcoming' || state === 'skipped' ? 'text-slate-400' : 'font-medium text-slate-800'}`}>
              {stage}
              {state === 'skipped' && <span className="block">skipped</span>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
