import { useCallback, useMemo, useRef, useState } from 'react'
import { AppContext } from './AppContext.js'

const STORAGE_KEY = 'pulseops.author'

function readStored() {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export default function AppProvider({ children }) {
  const [author, setAuthorState] = useState(readStored)
  const [error, setError] = useState(null)
  const authorInput = useRef(null)

  const setAuthor = useCallback((value) => {
    setAuthorState(value)
    try {
      localStorage.setItem(STORAGE_KEY, value)
    } catch {
      // Storage unavailable: the name simply won't survive a reload.
    }
  }, [])

  const showError = useCallback((err) => setError(err?.message ?? String(err)), [])
  const clearError = useCallback(() => setError(null), [])

  /** Returns the trimmed author name, or null after prompting the user to enter one. */
  const requireAuthor = useCallback(() => {
    const name = author.trim()
    if (name) return name
    setError('Enter your name in "Acting as" first. It is recorded on the incident timeline.')
    authorInput.current?.focus()
    return null
  }, [author])

  const value = useMemo(
    () => ({ author, setAuthor, authorInput, requireAuthor, error, showError, clearError }),
    [author, setAuthor, requireAuthor, error, showError, clearError],
  )
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
