const styles = {
  'SEV-1': 'bg-red-50 text-red-700 ring-red-600/30',
  'SEV-2': 'bg-orange-50 text-orange-700 ring-orange-600/30',
  'SEV-3': 'bg-amber-50 text-amber-800 ring-amber-600/30',
  'SEV-4': 'bg-slate-100 text-slate-600 ring-slate-500/30',
}

export default function SeverityBadge({ severity }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${styles[severity] ?? styles['SEV-4']}`}>
      {severity}
    </span>
  )
}
