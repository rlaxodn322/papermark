import { useMemo } from 'react'
import { annotBBox, annotTopY } from '../measure'
import { useStore } from '../store'
import { KIND_LABEL, type Annotation } from '../types'
import { Glyph } from './icons'

/** 주석의 본문 텍스트 (text/note 는 본문, 나머지는 코멘트 필드) */
function bodyOf(a: Annotation): string {
  if (a.kind === 'text' || a.kind === 'note') return a.text
  return a.note ?? ''
}

function badgeOf(a: Annotation): string {
  if (a.kind === 'number') return String(a.n)
  if (a.kind === 'stamp') return a.label
  return KIND_LABEL[a.kind]
}

export function CommentPanel() {
  const annots = useStore((s) => s.annots)
  const selected = useStore((s) => s.selected)
  const select = useStore((s) => s.select)
  const patchLive = useStore((s) => s.patchLive)
  const pushHistory = useStore((s) => s.pushHistory)
  const remove = useStore((s) => s.remove)
  const requestScroll = useStore((s) => s.requestScroll)
  const doc = useStore((s) => s.doc)

  const sorted = useMemo(
    () => [...annots].sort((a, b) => a.page - b.page || annotTopY(b) - annotTopY(a)),
    [annots]
  )

  const goto = (a: Annotation) => {
    select(a.id)
    requestScroll(a.page, annotBBox(a).y + annotBBox(a).h)
  }

  const copySummary = async () => {
    const lines = sorted.map((a) => {
      const body = bodyOf(a).replace(/\n/g, ' ')
      return `p.${a.page}  [${badgeOf(a)}] ${body}`.trimEnd()
    })
    const text = `${doc?.name ?? ''} 검토 의견 (${sorted.length}건)\n${'-'.repeat(40)}\n${lines.join('\n')}`
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      window.prompt('복사할 내용', text)
    }
  }

  return (
    <aside className="pm-panel">
      <div className="pm-panel-head">
        <strong>주석 목록</strong>
        <span className="pm-count">{sorted.length}</span>
        <button type="button" className="pm-btn pm-btn-sm" onClick={copySummary} disabled={!sorted.length}>
          요약 복사
        </button>
      </div>

      {!sorted.length && (
        <p className="pm-panel-empty">
          아직 주석이 없습니다.
          <br />
          왼쪽 도구를 선택해 표시하세요.
        </p>
      )}

      <ul className="pm-panel-list">
        {sorted.map((a) => (
          <li key={a.id} className={`pm-comment${selected === a.id ? ' is-active' : ''}`} onClick={() => goto(a)}>
            <div className="pm-comment-head">
              <span className={`pm-badge pm-badge-${a.kind}`} style={{ borderColor: a.color }}>
                {badgeOf(a)}
              </span>
              <span className="pm-comment-page">p.{a.page}</span>
              <button
                type="button"
                className="pm-icon-btn pm-icon-sm"
                title="삭제"
                onClick={(e) => {
                  e.stopPropagation()
                  remove(a.id)
                }}
              >
                <Glyph name="trash" />
              </button>
            </div>
            <textarea
              className="pm-comment-input"
              rows={2}
              placeholder={a.kind === 'text' || a.kind === 'note' ? '내용' : '수정 의견을 적어 두세요'}
              value={bodyOf(a)}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              onFocus={pushHistory}
              onChange={(e) => {
                const v = e.target.value
                if (a.kind === 'text' || a.kind === 'note') patchLive(a.id, { text: v } as any)
                else patchLive(a.id, { note: v } as any)
              }}
            />
          </li>
        ))}
      </ul>
    </aside>
  )
}
