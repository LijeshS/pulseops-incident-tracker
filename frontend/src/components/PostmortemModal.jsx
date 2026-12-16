import { useState } from 'react'
import { Check, Copy, Download } from 'lucide-react'
import Modal from './Modal.jsx'

export default function PostmortemModal({ incidentCode, markdown, onClose }) {
  const [message, setMessage] = useState('')

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown)
      setMessage('Copied to clipboard')
    } catch {
      setMessage('Could not access the clipboard. Select the text and copy it manually.')
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${incidentCode}-postmortem.md`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  return (
    <Modal title={`Post-mortem: ${incidentCode}`} onClose={onClose} wide>
      <pre tabIndex={0} className="max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded-md border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed">
        {markdown}
      </pre>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="mr-auto text-xs text-slate-500" role="status">{message}</span>
        <button type="button" className="btn" onClick={copy}>
          {message.startsWith('Copied') ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          Copy Markdown
        </button>
        <button type="button" className="btn-primary" onClick={download}>
          <Download className="size-4" aria-hidden /> Download .md
        </button>
      </div>
    </Modal>
  )
}
