import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { fitPage, fitWidth } from './MenuBar'
import { Glyph } from './icons'

export function StatusBar() {
  const doc = useStore((s) => s.doc)
  const page = useStore((s) => s.page)
  const scale = useStore((s) => s.scale)
  const setScale = useStore((s) => s.setScale)
  const requestScroll = useStore((s) => s.requestScroll)
  const annots = useStore((s) => s.annots)
  const [input, setInput] = useState(String(page))

  useEffect(() => setInput(String(page)), [page])

  if (!doc) return null

  const go = (n: number) => {
    const p = Math.min(doc.numPages, Math.max(1, n))
    requestScroll(p)
  }

  return (
    <footer className="pm-status">
      <div className="pm-status-group">
        <button type="button" className="pm-icon-btn" onClick={() => go(page - 1)} disabled={page <= 1} title="이전 페이지">
          ‹
        </button>
        <input
          className="pm-page-input"
          value={input}
          onChange={(e) => setInput(e.target.value.replace(/[^0-9]/g, ''))}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') go(Number(input) || 1)
          }}
          onBlur={() => setInput(String(page))}
        />
        <span className="pm-muted">/ {doc.numPages}</span>
        <button
          type="button"
          className="pm-icon-btn"
          onClick={() => go(page + 1)}
          disabled={page >= doc.numPages}
          title="다음 페이지"
        >
          ›
        </button>
      </div>

      <div className="pm-status-group">
        <button type="button" className="pm-icon-btn" onClick={() => setScale(scale / 1.15)} title="축소 (Ctrl -)">
          <Glyph name="zoomOut" />
        </button>
        <span className="pm-zoom">{Math.round(scale * 100)}%</span>
        <button type="button" className="pm-icon-btn" onClick={() => setScale(scale * 1.15)} title="확대 (Ctrl +)">
          <Glyph name="zoomIn" />
        </button>
        <button type="button" className="pm-btn pm-btn-sm" onClick={fitWidth}>
          너비 맞춤
        </button>
        <button type="button" className="pm-btn pm-btn-sm" onClick={fitPage}>
          <Glyph name="fit" /> 페이지 맞춤
        </button>
      </div>

      <div className="pm-status-group pm-status-right">
        <span className="pm-muted">주석 {annots.length}개</span>
      </div>
    </footer>
  )
}
