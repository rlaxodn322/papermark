import type { Annotation, Rect } from '../types'
import { isRectShape } from '../types'

export type HandleKey = 'bl' | 'br' | 'tr' | 'tl' | 'from' | 'to'

export interface Handle {
  key: HandleKey
  /** viewport(화면) 좌표 */
  vx: number
  vy: number
}

/** 리사이즈 핸들 위치. 회전된 페이지에서도 화면 좌표로 정확히 나온다. */
export function getHandles(a: Annotation, vp: any): Handle[] {
  const V = (x: number, y: number): [number, number] => vp.convertToViewportPoint(x, y)
  if (isRectShape(a)) {
    const r: Rect = a.rect
    const pts: [HandleKey, number, number][] = [
      ['bl', r.x, r.y],
      ['br', r.x + r.w, r.y],
      ['tr', r.x + r.w, r.y + r.h],
      ['tl', r.x, r.y + r.h],
    ]
    return pts.map(([key, x, y]) => {
      const [vx, vy] = V(x, y)
      return { key, vx, vy }
    })
  }
  if (a.kind === 'arrow') {
    const [fx, fy] = V(a.from[0], a.from[1])
    const [tx, ty] = V(a.to[0], a.to[1])
    return [
      { key: 'from', vx: fx, vy: fy },
      { key: 'to', vx: tx, vy: ty },
    ]
  }
  return []
}

/** 핸들을 끌었을 때의 새 rect (반대편 모서리 고정) */
export function resizeRect(r: Rect, key: HandleKey, ux: number, uy: number): Rect {
  let x1 = r.x
  let y1 = r.y
  let x2 = r.x + r.w
  let y2 = r.y + r.h
  if (key === 'bl') {
    x1 = ux
    y1 = uy
  } else if (key === 'br') {
    x2 = ux
    y1 = uy
  } else if (key === 'tr') {
    x2 = ux
    y2 = uy
  } else if (key === 'tl') {
    x1 = ux
    y2 = uy
  }
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.max(1, Math.abs(x2 - x1)),
    h: Math.max(1, Math.abs(y2 - y1)),
  }
}
