import { useEffect, type ReactNode } from 'react'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  /** 아래쪽 버튼 줄 */
  footer?: ReactNode
  wide?: boolean
}

export function Modal({ title, onClose, children, footer, wide }: Props) {
  // Esc 로 닫기. 창이 떠 있는 동안 도구 단축키가 먹지 않도록 여기서 이벤트를 삼킨다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return (
    <div className="pm-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`pm-modal${wide ? ' is-wide' : ''}`} role="dialog" aria-label={title}>
        <div className="pm-modal-head">
          <h2>{title}</h2>
          <button type="button" className="pm-icon-btn" onClick={onClose} title="닫기 (Esc)">
            ✕
          </button>
        </div>
        <div className="pm-modal-body">{children}</div>
        {footer && <div className="pm-modal-foot">{footer}</div>}
      </div>
    </div>
  )
}
