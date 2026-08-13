import { FONT_FAMILY, LINE_HEIGHT, NOTE_PAD, STAMP_PAD_X, STAMP_PAD_Y, anchoredSize, noteLines, textWidth } from '../measure'
import type { CheckAnnot, NoteAnnot, NumberAnnot, StampAnnot, TextAnnot } from '../types'

/**
 * 글자가 들어가는 주석은 저장 시 캔버스로 그려 PNG 로 삽입한다.
 *
 * 왜 PNG 인가:
 *  - pdf-lib 의 표준 폰트는 한글을 지원하지 않는다. 한글 TTF 를 임베드하려면
 *    시스템 폰트 파일에 의존해야 하고(폐쇄망/포터블 환경에서 불안정),
 *    폰트 라이선스 문제도 생긴다.
 *  - 캔버스 렌더링은 화면에 보이는 모습과 100% 동일한 결과를 보장한다.
 * 대가: 저장본에서 주석 글자는 텍스트 검색/선택이 되지 않는다(도장·메모 성격이므로 실무상 무방).
 */
const SS = 4 // 슈퍼샘플링 배율 (인쇄 품질)

export interface Png {
  dataUrl: string
  /** 사용자 공간(pt) 크기 */
  w: number
  h: number
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(w * SS))
  c.height = Math.max(1, Math.ceil(h * SS))
  const g = c.getContext('2d')!
  g.scale(SS, SS)
  g.textBaseline = 'alphabetic'
  return { c, g }
}

function finish(c: HTMLCanvasElement, w: number, h: number): Png {
  return { dataUrl: c.toDataURL('image/png'), w, h }
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  g.beginPath()
  g.moveTo(x + rr, y)
  g.arcTo(x + w, y, x + w, y + h, rr)
  g.arcTo(x + w, y + h, x, y + h, rr)
  g.arcTo(x, y + h, x, y, rr)
  g.arcTo(x, y, x + w, y, rr)
  g.closePath()
}

export function renderTextPng(a: TextAnnot): Png {
  const lines = (a.text || '').split('\n')
  const { w, h } = anchoredSize(a)
  const { c, g } = makeCanvas(w, h)
  g.font = `${a.size}px ${FONT_FAMILY}`
  g.fillStyle = a.color
  lines.forEach((l, i) => g.fillText(l, 1, i * a.size * LINE_HEIGHT + a.size * 1.02))
  return finish(c, w, h)
}

export function renderNotePng(a: NoteAnnot): Png {
  const lines = noteLines(a)
  const { w, h } = anchoredSize(a)
  const { c, g } = makeCanvas(w, h)

  g.fillStyle = a.color || '#fff2a8'
  g.strokeStyle = '#c9a227'
  g.lineWidth = 0.8
  roundRect(g, 0.4, 0.4, w - 0.8, h - 0.8, 3)
  g.fill()
  g.stroke()

  g.font = `${a.size}px ${FONT_FAMILY}`
  g.fillStyle = '#3f3200'
  lines.forEach((l, i) => g.fillText(l, NOTE_PAD, NOTE_PAD + i * a.size * LINE_HEIGHT + a.size * 1.02))
  return finish(c, w, h)
}

export function renderStampPng(a: StampAnnot): Png {
  const { w, h } = anchoredSize(a)
  const { c, g } = makeCanvas(w, h)
  const bw = Math.max(1.2, a.size * 0.13)

  g.strokeStyle = a.color
  g.lineWidth = bw
  roundRect(g, bw / 2, bw / 2, w - bw, h - bw, a.size * 0.28)
  g.stroke()

  g.fillStyle = a.color
  g.font = `700 ${a.size}px ${FONT_FAMILY}`
  const lw = textWidth(a.label, a.size, true)
  g.fillText(a.label, (w - lw) / 2, STAMP_PAD_Y + a.size * 1.02)

  if (a.withDate) {
    const ds = a.size * 0.72
    g.font = `${ds}px ${FONT_FAMILY}`
    const dw = textWidth(a.date, ds)
    g.fillText(a.date, (w - dw) / 2, STAMP_PAD_Y + a.size * LINE_HEIGHT + ds * 1.02)
  }
  return finish(c, w, h)
}

export function renderNumberPng(a: NumberAnnot): Png {
  const s = a.size
  const { c, g } = makeCanvas(s, s)
  const r = s / 2
  g.beginPath()
  g.arc(r, r, r - s * 0.06, 0, Math.PI * 2)
  g.fillStyle = a.color
  g.fill()

  const fs = s * 0.62
  g.font = `700 ${fs}px ${FONT_FAMILY}`
  g.fillStyle = '#ffffff'
  const label = String(a.n)
  const lw = textWidth(label, fs, true)
  g.fillText(label, r - lw / 2, r + fs * 0.36)
  return finish(c, s, s)
}

export function renderCheckPng(a: CheckAnnot): Png {
  const s = a.size
  const { c, g } = makeCanvas(s, s)
  const lw = Math.max(1, s * 0.09)
  g.strokeStyle = a.color
  g.lineWidth = lw
  g.lineJoin = 'round'
  g.lineCap = 'round'
  roundRect(g, lw / 2, lw / 2, s - lw, s - lw, s * 0.12)
  g.stroke()

  if (a.checked) {
    g.beginPath()
    g.moveTo(s * 0.22, s * 0.52)
    g.lineTo(s * 0.43, s * 0.74)
    g.lineTo(s * 0.8, s * 0.24)
    g.lineWidth = lw * 1.5
    g.stroke()
  }
  return finish(c, s, s)
}
