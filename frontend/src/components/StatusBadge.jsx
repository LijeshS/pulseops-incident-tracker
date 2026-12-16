const styles = {
  Open: 'bg-red-500',
  Investigating: 'bg-amber-500',
  Mitigated: 'bg-sky-500',
  Resolved: 'bg-emerald-500',
}

export default function StatusBadge({ status }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-slate-700">
      <span className={`size-2 rounded-full ${styles[status]}`} aria-hidden />
      {status}
    </span>
  )
}
