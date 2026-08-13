import { memo } from 'react'
import { isAnchored, type Annotation, type Pt, type Rect } from '../types'
import { FONT_FAMILY, LINE_HEIGHT, NOTE_PAD, STAMP_PAD_Y, anchoredSize, annotBBox, noteLines } from '../measure'
import { getHandles } from './handles'

export type Draft =
  | { mode: 'marquee'; kind: 'strike' | 'highlight' | 'cover'; rect: Rect }
  | { mode: 'shape'; kind: 'rect' | 'ellipse'; rect: Rect; color: string; width: number }
  | { mode: 'pen'; points: Pt[]; color: string; width: number }
  | { mode: 'arrow'; from: Pt; to: Pt; color: string; width: number }

interface Props {
  annots: Annotation[]
  vp: any
  scale: number
  selectedId: string | null
  draft: Draft | null
}

type V = (x: number, y: number) => [number, number]

function rectCorners(r: Rect, V: V): string {
  const p = [
    V(r.x, r.y),
    V(r.x + r.w, r.y),
    V(r.x + r.w, r.y + r.h),
    V(r.x, r.y + r.h),
  ]
  return p.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
}

function rectBoxV(r: Rect, V: V) {
  const xs: number[] = []
  const ys: number[] = []
  for (const [x, y] of [V(r.x, r.y), V(r.x + r.w, r.y), V(r.x + r.w, r.y + r.h), V(r.x, r.y + r.h)]) {
    xs.push(x)
    ys.push(y)
  }
  const x1 = Math.min(...xs)
  const y1 = Math.min(...ys)
  return { x: x1, y: y1, w: Math.max(...xs) - x1, h: Math.max(...ys) - y1 }
}

function penPath(points: Pt[], V: V): string {
  if (!points.length) return ''
  const p = points.map(([x, y]) => V(x, y))
  if (p.length === 1) return `M ${p[0][0]} ${p[0][1]} l 0.1 0`
  let d = `M ${p[0][0].toFixed(2)} ${p[0][1].toFixed(2)}`
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2
    const my = (p[i][1] + p[i + 1][1]) / 2
    d += ` Q ${p[i][0].toFixed(2)} ${p[i][1].toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)}`
  }
  const last = p[p.length - 1]
  d += ` L ${last[0].toFixed(2)} ${last[1].toFixed(2)}`
  return d
}

function ArrowMark({ from, to, color, width, V }: { from: Pt; to: Pt; color: string; width: number; V: V }) {
  const [fx, fy] = V(from[0], from[1])
  const [tx, ty] = V(to[0], to[1])
  const ang = Math.atan2(ty - fy, tx - fx)
  const len = Math.max(7, width * 4.5)
  const a1 = ang + Math.PI + 0.42
  const a2 = ang + Math.PI - 0.42
  return (
    <g stroke={color} strokeWidth={width} strokeLinecap="round" fill="none">
      <line x1={fx} y1={fy} x2={tx} y2={ty} />
      <line x1={tx} y1={ty} x2={tx + Math.cos(a1) * len} y2={ty + Math.sin(a1) * len} />
      <line x1={tx} y1={ty} x2={tx + Math.cos(a2) * len} y2={ty + Math.sin(a2) * len} />
    </g>
  )
}

/** 벡터 계열 주석 (SVG) */
function VectorAnnot({ a, V, s }: { a: Annotation; V: V; s: number }) {
  switch (a.kind) {
    case 'strike':
      return (
        <g stroke={a.color} strokeWidth={a.width * s} strokeLinecap="butt">
          {a.lines.map((l, i) => {
            const [x1, y1] = V(l[0], l[1])
            const [x2, y2] = V(l[2], l[3])
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />
          })}
        </g>
      )
    case 'highlight':
      return (
        <g style={{ mixBlendMode: 'multiply' }} fill={a.color} opacity={0.42}>
          {a.rects.map((r, i) => (
            <polygon key={i} points={rectCorners(r, V)} />
          ))}
        </g>
      )
    case 'pen':
      return (
        <path d={penPath(a.points, V)} stroke={a.color} strokeWidth={a.width * s} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )
    case 'rect':
      return <polygon points={rectCorners(a.rect, V)} stroke={a.color} strokeWidth={a.width * s} fill="none" />
    case 'cover':
      return <polygon points={rectCorners(a.rect, V)} stroke={a.color} strokeWidth={a.width * s} fill="#ffffff" />
    case 'ellipse': {
      const b = rectBoxV(a.rect, V)
      return (
        <ellipse
          cx={b.x + b.w / 2}
          cy={b.y + b.h / 2}
          rx={Math.max(0.5, b.w / 2)}
          ry={Math.max(0.5, b.h / 2)}
          stroke={a.color}
          strokeWidth={a.width * s}
          fill="none"
        />
      )
    }
    case 'arrow':
      return <ArrowMark from={a.from} to={a.to} color={a.color} width={a.width * s} V={V} />
    default:
      return null
  }
}

/** 글자/마커 계열 주석 (HTML — 화면 글꼴 그대로) */
function HtmlAnnot({ a, V, s }: { a: Annotation; V: V; s: number }) {
  if (!isAnchored(a)) return null
  const { w, h } = anchoredSize(a)
  const [vx, vy] = V(a.x, a.y)
  const base: React.CSSProperties = {
    position: 'absolute',
    left: vx,
    top: vy,
    width: w * s,
    height: h * s,
    fontFamily: FONT_FAMILY,
    pointerEvents: 'none',
  }

  switch (a.kind) {
    case 'text':
      return (
        <div
          style={{
            ...base,
            color: a.color,
            fontSize: a.size * s,
            lineHeight: `${a.size * s * LINE_HEIGHT}px`,
            whiteSpace: 'pre',
            paddingLeft: 1 * s,
          }}
        >
          {a.text}
        </div>
      )

    case 'note':
      return (
        <div
          className="pm-note"
          style={{
            ...base,
            background: a.color || '#fff2a8',
            fontSize: a.size * s,
            lineHeight: `${a.size * s * LINE_HEIGHT}px`,
            padding: NOTE_PAD * s,
            borderRadius: 3 * s,
          }}
        >
          {noteLines(a).map((l, i) => (
            <div key={i} style={{ whiteSpace: 'pre' }}>
              {l || ' '}
            </div>
          ))}
        </div>
      )

    case 'stamp':
      return (
        <div
          className="pm-stamp"
          style={{
            ...base,
            color: a.color,
            borderColor: a.color,
            borderWidth: Math.max(1, a.size * 0.13 * s),
            borderRadius: a.size * 0.28 * s,
            paddingTop: STAMP_PAD_Y * s,
          }}
        >
          <div style={{ fontSize: a.size * s, lineHeight: `${a.size * s * LINE_HEIGHT}px`, fontWeight: 700 }}>{a.label}</div>
          {a.withDate && (
            <div style={{ fontSize: a.size * 0.72 * s, lineHeight: `${a.size * 0.72 * s * LINE_HEIGHT}px` }}>{a.date}</div>
          )}
        </div>
      )

    case 'number':
      return (
        <div
          className="pm-number"
          style={{ ...base, background: a.color, fontSize: a.size * 0.62 * s, lineHeight: `${a.size * s}px` }}
        >
          {a.n}
        </div>
      )

    case 'check':
      return (
        <div
          className="pm-check"
          style={{
            ...base,
            borderColor: a.color,
            color: a.color,
            borderWidth: Math.max(1, a.size * 0.09 * s),
            borderRadius: a.size * 0.12 * s,
            fontSize: a.size * 0.8 * s,
            lineHeight: `${a.size * s}px`,
          }}
        >
          {a.checked ? '✓' : ''}
        </div>
      )

    default:
      return null
  }
}

const VECTOR_KINDS = new Set(['strike', 'highlight', 'pen', 'rect', 'ellipse', 'arrow', 'cover'])

function AnnotLayerImpl({ annots, vp, scale, selectedId, draft }: Props) {
  const V: V = (x, y) => vp.convertToViewportPoint(x, y) as [number, number]
  const selected = annots.find((a) => a.id === selectedId) ?? null
  const selBox = selected ? rectBoxV(annotBBox(selected), V) : null
  const handles = selected ? getHandles(selected, vp) : []

  return (
    <>
      <svg className="pm-svg" width={vp.width} height={vp.height} viewBox={`0 0 ${vp.width} ${vp.height}`}>
        {annots.filter((a) => VECTOR_KINDS.has(a.kind)).map((a) => (
          <VectorAnnot key={a.id} a={a} V={V} s={scale} />
        ))}

        {/* 그리는 중 미리보기 */}
        {draft?.mode === 'marquee' && (
          <polygon
            points={rectCorners(draft.rect, V)}
            className={draft.kind === 'cover' ? 'pm-draft-cover' : 'pm-draft-marquee'}
          />
        )}
        {draft?.mode === 'shape' &&
          (draft.kind === 'rect' ? (
            <polygon points={rectCorners(draft.rect, V)} stroke={draft.color} strokeWidth={draft.width * scale} fill="none" />
          ) : (
            (() => {
              const b = rectBoxV(draft.rect, V)
              return (
                <ellipse
                  cx={b.x + b.w / 2}
                  cy={b.y + b.h / 2}
                  rx={Math.max(0.5, b.w / 2)}
                  ry={Math.max(0.5, b.h / 2)}
                  stroke={draft.color}
                  strokeWidth={draft.width * scale}
                  fill="none"
                />
              )
            })()
          ))}
        {draft?.mode === 'pen' && (
          <path
            d={penPath(draft.points, V)}
            stroke={draft.color}
            strokeWidth={draft.width * scale}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {draft?.mode === 'arrow' && (
          <ArrowMark from={draft.from} to={draft.to} color={draft.color} width={draft.width * scale} V={V} />
        )}

        {/* 선택 표시 */}
        {selBox && (
          <rect
            className="pm-selbox"
            x={selBox.x - 3}
            y={selBox.y - 3}
            width={selBox.w + 6}
            height={selBox.h + 6}
          />
        )}
        {handles.map((h) => (
          <rect key={h.key} className="pm-handle" x={h.vx - 4} y={h.vy - 4} width={8} height={8} />
        ))}
      </svg>

      <div className="pm-html">
        {annots.filter((a) => !VECTOR_KINDS.has(a.kind)).map((a) => (
          <HtmlAnnot key={a.id} a={a} V={V} s={scale} />
        ))}
      </div>
    </>
  )
}

export const AnnotLayer = memo(AnnotLayerImpl)
