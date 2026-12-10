import { useEffect } from 'react'
import type { ReactNode } from 'react'
import './Modal.css'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  readsUnavailable: boolean
  readError: string
  onRetryReads: () => void
}

export function Modal({ title, onClose, children, readsUnavailable, readError, onRetryReads }: Props) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal>
        <div className="modal__header">
          <h2 className="modal__title">{title}</h2>
          <button className="modal__close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="modal__body">
          {readError && (
            <div role="alert">
              <p>Data may be stale. Changes are disabled: {readError}</p>
              {onRetryReads && (
                <button className="btn btn--secondary btn--sm" onClick={onRetryReads}>
                  Retry
                </button>
              )}
            </div>
          )}
          {!readError && readsUnavailable && <p>Refreshing data…</p>}
          <fieldset
            disabled={readsUnavailable}
            style={{
              border: 0,
              padding: 0,
              margin: 0,
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            {children}
          </fieldset>
        </div>
      </div>
    </div>
  )
}
