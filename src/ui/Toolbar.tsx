import { useStore } from '../store'
import type { Annotation, Tool } from '../types'
import { ToolIcon } from './icons'

interface ToolDef {
  tool: Tool
  label: string
  key: string
}

export const TOOLS: ToolDef[] = [
  { tool: 'select', label: '선택', key: 'V' },
  { tool: 'strike', label: '취소선', key: 'S' },
  { tool: 'highlight', label: '형광펜', key: 'H' },
  { tool: 'text', label: '텍스트', key: 'T' },
  { tool: 'pen', label: '자유펜', key: 'P' },
  { tool: 'rect', label: '사각형', key: 'R' },
  { tool: 'ellipse', label: '원', key: 'O' },
  { tool: 'arrow', label: '화살표', key: 'A' },
  { tool: 'cover', label: '가리기', key: 'B' },
  { tool: 'number', label: '번호', key: 'N' },
  { tool: 'check', label: '체크', key: 'C' },
  { tool: 'note', label: '메모', key: 'M' },
  { tool: 'stamp', label: '스탬프', key: 'K' },
]

export function ToolRail() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const hasDoc = useStore((s) => !!s.doc)

  return (
    <nav className="pm-rail" aria-label="주석 도구">
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          type="button"
          className={`pm-rail-btn${tool === t.tool ? ' is-active' : ''}`}
          disabled={!hasDoc && t.tool !== 'select'}
          onClick={() => setTool(t.tool)}
          title={`${t.label} (${t.key})`}
        >
          <ToolIcon tool={t.tool} />
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  )
}

const STROKE_COLORS = ['#e11d1d', '#1d4ed8', '#111827', '#15803d']
const HIGHLIGHT_COLORS = ['#ffe600', '#8ef58e', '#ff9ecf']
const TEXT_COLORS = ['#111827', '#e11d1d', '#1d4ed8']
const WIDTHS = [1, 2, 3, 5]
const TEXT_SIZES = [10, 12, 14, 18, 24, 32]
const STAMPS = ['승인', '확인', '반려', '검토완료']

function Swatches({ colors, value, onPick }: { colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div className="pm-swatches">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          className={`pm-swatch${value.toLowerCase() === c.toLowerCase() ? ' is-active' : ''}`}
          style={{ background: c }}
          onClick={() => onPick(c)}
          title={c}
        />
      ))}
    </div>
  )
}

/**
 * 상단 속성 바. 주석이 선택돼 있으면 **선택된 주석의 속성**을 바꾸고,
 * 아니면 앞으로 그릴 주석의 기본값을 바꾼다.
 */
export function PropsBar() {
  const tool = useStore((s) => s.tool)
  const style = useStore((s) => s.style)
  const setStyle = useStore((s) => s.setStyle)
  const selectedId = useStore((s) => s.selected)
  const annots = useStore((s) => s.annots)
  const patch = useStore((s) => s.patch)
  const remove = useStore((s) => s.remove)

  const sel: Annotation | undefined = annots.find((a) => a.id === selectedId)
  const kind = sel ? sel.kind : tool

  const setColor = (c: string) => {
    if (sel) patch(sel.id, { color: c } as any)
    else if (kind === 'highlight') setStyle({ highlight: c })
    else if (kind === 'text' || kind === 'note') setStyle({ textColor: c })
    else setStyle({ stroke: c })
  }
  const setWidth = (w: number) => {
    if (sel) patch(sel.id, { width: w } as any)
    else setStyle({ width: w })
  }
  const setSize = (n: number) => {
    if (sel) patch(sel.id, { size: n } as any)
    else setStyle({ textSize: n })
  }

  const curColor =
    sel?.color ??
    (kind === 'highlight' ? style.highlight : kind === 'text' || kind === 'note' ? style.textColor : style.stroke)
  const curWidth = (sel as any)?.width ?? style.width
  const curSize = (sel as any)?.size ?? style.textSize

  const showStroke = ['strike', 'pen', 'rect', 'ellipse', 'arrow', 'cover', 'number', 'check', 'stamp'].includes(kind)
  const showWidth = ['strike', 'pen', 'rect', 'ellipse', 'arrow'].includes(kind)
  const showSize = ['text', 'number', 'check', 'stamp', 'note'].includes(kind)

  return (
    <div className="pm-props">
      <span className="pm-props-title">{sel ? '선택한 주석' : TOOLS.find((t) => t.tool === tool)?.label}</span>

      {kind === 'highlight' && <Swatches colors={HIGHLIGHT_COLORS} value={curColor} onPick={setColor} />}
      {kind === 'text' && <Swatches colors={TEXT_COLORS} value={curColor} onPick={setColor} />}
      {showStroke && <Swatches colors={STROKE_COLORS} value={curColor} onPick={setColor} />}

      {showWidth && (
        <label className="pm-field">
          굵기
          <select value={curWidth} onChange={(e) => setWidth(Number(e.target.value))}>
            {WIDTHS.map((w) => (
              <option key={w} value={w}>
                {w}pt
              </option>
            ))}
          </select>
        </label>
      )}

      {showSize && (
        <label className="pm-field">
          크기
          <select value={curSize} onChange={(e) => setSize(Number(e.target.value))}>
            {TEXT_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}pt
              </option>
            ))}
          </select>
        </label>
      )}

      {kind === 'stamp' && (
        <>
          <label className="pm-field">
            문구
            <select
              value={(sel as any)?.label ?? style.stampLabel}
              onChange={(e) => (sel ? patch(sel.id, { label: e.target.value } as any) : setStyle({ stampLabel: e.target.value }))}
            >
              {STAMPS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="pm-check-field">
            <input
              type="checkbox"
              checked={(sel as any)?.withDate ?? style.stampDate}
              onChange={(e) => (sel ? patch(sel.id, { withDate: e.target.checked } as any) : setStyle({ stampDate: e.target.checked }))}
            />
            날짜 표시
          </label>
        </>
      )}

      {kind === 'strike' && !sel && <span className="pm-hint">드래그한 영역의 글자에 자동으로 선이 그어집니다</span>}
      {kind === 'highlight' && !sel && <span className="pm-hint">글자 위를 드래그하세요</span>}
      {kind === 'cover' && !sel && <span className="pm-hint">가릴 영역을 드래그하세요 (원본은 그대로)</span>}

      {sel && (
        <button type="button" className="pm-btn pm-btn-danger" onClick={() => remove(sel.id)}>
          삭제 (Del)
        </button>
      )}
    </div>
  )
}
