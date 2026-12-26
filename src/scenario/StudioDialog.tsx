import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import './scenario.css'

export function StudioDialog({
  title,
  tag,
  icon,
  children,
  feedback,
  footer,
  onClose,
  busy = false,
  compact = false,
}: {
  title: string
  tag?: string
  icon: ReactNode
  children: ReactNode
  feedback?: ReactNode
  footer: ReactNode
  onClose: () => void
  busy?: boolean
  compact?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useEffect(() => {
    const node = ref.current
    node?.showModal()
    return () => node?.close()
  }, [])
  return (
    <dialog
      className={'studio-dialog' + (compact ? ' studio-compact' : '')}
      ref={ref}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <div className="studio-shell">
        <header className="studio-header">
          <span className="studio-symbol">{icon}</span>
          <div>
            {tag && <span className="studio-eyebrow">{tag}</span>}
            <h2 id={heading}>{title}</h2>
          </div>
          <button
            type="button"
            aria-label="닫기"
            className="studio-iconbtn studio-close"
            disabled={busy}
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </header>
        <div className="studio-scroll" inert={busy} aria-busy={busy}>
          {children}
        </div>
        {feedback}
        <footer className="studio-footer">{footer}</footer>
      </div>
    </dialog>
  )
}
