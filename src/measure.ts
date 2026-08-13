import type { Annotation, Rect } from './types'
import { isAnchored, isRectShape } from './types'

/** 화면과 저장본이 같은 글꼴을 쓰도록 한 곳에서만 정의한다. */
export const FONT_FAMILY = '"Malgun Gothic", "맑은 고딕", "Segoe UI", sans-serif'
export const LINE_HEIGHT = 1.35

/** 메모(노란 포스트잇) 최대 폭 / 안쪽 여백 (pt) */
export const NOTE_MAX_W = 190
export const NOTE_PAD = 6
/** 스탬프 안쪽 여백 (pt) */
export const STAMP_PAD_X = 10
export const STAMP_PAD_Y = 6

let _ctx: CanvasRenderingContext2D | null = null
function mctx(): CanvasRenderingContext2D {
  if (!_ctx) {
    const c = document.createElement('canvas')
    c.width = c.height = 8
    _ctx = c.getContext('2d')!
  }
  return _ctx
}

export function fontOf(size: number, bold = false): string {
  return `${bold ? '700 ' : ''}${size}px ${FONT_FAMILY}`
}

export function textWidth(text: string, size: number, bold = false): number {
  const g = mctx()
  g.font = fontOf(size, bold)
  return g.measureText(text).width
}

/**
 * 줄바꿈. 한글은 단어 경계가 없으므로 글자 단위로 접되,
 * 공백이 있으면 공백을 우선 경계로 사용한다.
 */
export function wrapLines(text: string, size: number, maxWidth: number): string[] {
  const out: string[] = []
  for (const raw of (text || '').split('\n')) {
    if (raw === '') {
      out.push('')
      continue
    }
    let line = ''
    let lastSpace = -1
    for (const ch of raw) {
      const next = line + ch
      if (textWidth(next, size) > maxWidth && line !== '') {
        if (lastSpace > 0) {
          out.push(line.slice(0, lastSpace))
          line = line.slice(lastSpace + 1) + ch
        } else {
          out.push(line)
          line = ch
        }
        lastSpace = -1
      } else {
        line = next
        if (ch === ' ') lastSpace = line.length - 1
      }
    }
    out.push(line)
  }
  return out.length ? out : ['']
}

export function blockSize(lines: string[], size: number, bold = false) {
  const w = lines.reduce((m, l) => Math.max(m, textWidth(l, size, bold)), 1)
  return { w, h: Math.max(1, lines.length) * size * LINE_HEIGHT }
}

/** 스탬프/메모/텍스트의 최종 줄 배열 — 화면과 저장본이 같은 결과를 쓰도록 공유 */
export function noteLines(a: { text: string; size: number }): string[] {
  return wrapLines(a.text || '', a.size, NOTE_MAX_W - NOTE_PAD * 2)
}

export function stampLines(a: { label: string; withDate: boolean; date: string }): string[] {
  return a.withDate ? [a.label, a.date] : [a.label]
}

/** 주석의 화면 기준 크기 (pt). 앵커형 주석 전용. */
export function anchoredSize(a: Annotation): { w: number; h: number } {
  switch (a.kind) {
    case 'text': {
      const lines = (a.text || ' ').split('\n')
      const s = blockSize(lines, a.size)
      return { w: s.w + 2, h: s.h }
    }
    case 'note': {
      const lines = noteLines(a)
      const s = blockSize(lines, a.size)
      return { w: Math.min(NOTE_MAX_W, s.w + NOTE_PAD * 2 + 2), h: s.h + NOTE_PAD * 2 }
    }
    case 'stamp': {
      const label = textWidth(a.label, a.size, true)
      const date = a.withDate ? textWidth(a.date, a.size * 0.72) : 0
      const w = Math.max(label, date) + STAMP_PAD_X * 2
      const h = a.size * LINE_HEIGHT + (a.withDate ? a.size * 0.72 * LINE_HEIGHT : 0) + STAMP_PAD_Y * 2
      return { w, h }
    }
    case 'number':
    case 'check':
      return { w: a.size, h: a.size }
    default:
      return { w: 0, h: 0 }
  }
}

export function normRect(x1: number, y1: number, x2: number, y2: number): Rect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  }
}

/** 주석 전체의 사용자 공간 경계 상자 */
export function annotBBox(a: Annotation): Rect {
  if (isAnchored(a)) {
    const { w, h } = anchoredSize(a)
    return { x: a.x, y: a.y - h, w, h }
  }
  if (isRectShape(a)) return a.rect
  switch (a.kind) {
    case 'highlight': {
      if (!a.rects.length) return { x: 0, y: 0, w: 0, h: 0 }
      const x1 = Math.min(...a.rects.map((r) => r.x))
      const y1 = Math.min(...a.rects.map((r) => r.y))
      const x2 = Math.max(...a.rects.map((r) => r.x + r.w))
      const y2 = Math.max(...a.rects.map((r) => r.y + r.h))
      return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
    }
    case 'strike': {
      const xs = a.lines.flatMap((l) => [l[0], l[2]])
      const ys = a.lines.flatMap((l) => [l[1], l[3]])
      if (!xs.length) return { x: 0, y: 0, w: 0, h: 0 }
      return normRect(Math.min(...xs), Math.min(...ys) - 2, Math.max(...xs), Math.max(...ys) + 2)
    }
    case 'pen': {
      const xs = a.points.map((p) => p[0])
      const ys = a.points.map((p) => p[1])
      if (!xs.length) return { x: 0, y: 0, w: 0, h: 0 }
      return normRect(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))
    }
    case 'arrow':
      return normRect(a.from[0], a.from[1], a.to[0], a.to[1])
  }
}

/** 정렬용 — 페이지 위쪽일수록 먼저 오도록 (y 는 아래가 0) */
export function annotTopY(a: Annotation): number {
  const b = annotBBox(a)
  return b.y + b.h
}

function distToSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(px - x1, py - y1)
  let t = ((px - x1) * dx + (py - y1) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

function inRect(r: Rect, x: number, y: number, tol: number): boolean {
  return x >= r.x - tol && x <= r.x + r.w + tol && y >= r.y - tol && y <= r.y + r.h + tol
}

/** 클릭 지점(사용자 공간)이 주석에 맞았는지 */
export function hitTest(a: Annotation, x: number, y: number, tol: number): boolean {
  switch (a.kind) {
    case 'strike':
      return a.lines.some((l) => distToSeg(x, y, l[0], l[1], l[2], l[3]) <= tol + a.width)
    case 'pen': {
      for (let i = 1; i < a.points.length; i++) {
        const p = a.points[i - 1]
        const q = a.points[i]
        if (distToSeg(x, y, p[0], p[1], q[0], q[1]) <= tol + a.width) return true
      }
      return a.points.length === 1 && Math.hypot(x - a.points[0][0], y - a.points[0][1]) <= tol + a.width
    }
    case 'arrow':
      return distToSeg(x, y, a.from[0], a.from[1], a.to[0], a.to[1]) <= tol + a.width
    case 'highlight':
      return a.rects.some((r) => inRect(r, x, y, 0))
    default:
      return inRect(annotBBox(a), x, y, tol)
  }
}

/** 주석을 (dx, dy) 만큼 평행이동한 새 객체 반환 (불변) */
export function translateAnnot(a: Annotation, dx: number, dy: number): Annotation {
  const mv = (r: Rect): Rect => ({ ...r, x: r.x + dx, y: r.y + dy })
  switch (a.kind) {
    case 'strike':
      return { ...a, lines: a.lines.map((l) => [l[0] + dx, l[1] + dy, l[2] + dx, l[3] + dy]) }
    case 'highlight':
      return { ...a, rects: a.rects.map(mv) }
    case 'pen':
      return { ...a, points: a.points.map((p): [number, number] => [p[0] + dx, p[1] + dy]) }
    case 'arrow':
      return { ...a, from: [a.from[0] + dx, a.from[1] + dy], to: [a.to[0] + dx, a.to[1] + dy] }
    case 'rect':
    case 'ellipse':
    case 'cover':
      return { ...a, rect: mv(a.rect) }
    default:
      return { ...a, x: a.x + dx, y: a.y + dy }
  }
}

let seq = 0
export function newId(): string {
  seq += 1
  return `a${seq}_${Math.floor(performance.now() * 1000).toString(36)}`
}

export function todayISO(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
