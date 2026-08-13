import type { Rect } from '../types'
import { normRect } from '../measure'

/**
 * 페이지의 텍스트 조각 — 모두 PDF 사용자 공간(pt) 기준.
 * baseline: 글자 기준선 y, h: 글자 높이
 */
export interface TextBox {
  x: number
  w: number
  baseline: number
  h: number
  str: string
}

const cache = new Map<string, TextBox[]>()

export function resetTextCache(): void {
  cache.clear()
}

/**
 * 텍스트 조각을 사용자 공간 박스로 추출한다.
 * 회전된(기울어진) 텍스트는 취소선 스냅 대상에서 제외한다.
 */
export async function getTextBoxes(pdf: any, pageNum: number): Promise<TextBox[]> {
  const key = `${pageNum}`
  const hit = cache.get(key)
  if (hit) return hit

  let boxes: TextBox[] = []
  try {
    const page = await pdf.getPage(pageNum)
    const content = await page.getTextContent()
    boxes = (content.items as any[])
      .filter((it) => typeof it.str === 'string' && it.str.trim() !== '' && Array.isArray(it.transform))
      .map((it) => {
        const t = it.transform as number[]
        // t = [a,b,c,d,e,f] — b/c 가 0 이 아니면 기울거나 회전된 텍스트
        const skewed = Math.abs(t[1]) > 0.01 || Math.abs(t[2]) > 0.01
        if (skewed) return null
        const h = Math.abs(it.height) > 0.01 ? it.height : Math.abs(t[3]) || 10
        const w = Math.abs(it.width) > 0.01 ? it.width : 0
        if (w <= 0) return null
        return { x: t[4], w, baseline: t[5], h, str: it.str } as TextBox
      })
      .filter((b): b is TextBox => b !== null)
  } catch {
    boxes = []
  }

  cache.set(key, boxes)
  return boxes
}

interface Span {
  baseline: number
  h: number
  x0: number
  x1: number
}

/**
 * 드래그 영역과 겹치는 텍스트 줄을 찾아 줄 단위 x 구간으로 병합한다.
 * 텍스트가 전혀 없으면 빈 배열 → 호출측에서 "직선 긋기" 로 대체.
 */
export function spansInRect(boxes: TextBox[], sel: Rect): Span[] {
  const selBot = sel.y
  const selTop = sel.y + sel.h
  const selX0 = sel.x
  const selX1 = sel.x + sel.w

  const parts: Span[] = []
  for (const b of boxes) {
    const boxBot = b.baseline - b.h * 0.22
    const boxTop = b.baseline + b.h * 0.82
    const overlap = Math.min(selTop, boxTop) - Math.max(selBot, boxBot)
    if (overlap <= b.h * 0.3) continue

    const x0 = Math.max(b.x, selX0)
    const x1 = Math.min(b.x + b.w, selX1)
    if (x1 - x0 < 0.5) continue

    parts.push({ baseline: b.baseline, h: b.h, x0, x1 })
  }
  if (!parts.length) return []

  // 기준선이 비슷한 조각끼리 한 줄로 묶는다
  parts.sort((a, b) => b.baseline - a.baseline || a.x0 - b.x0)
  const lines: Span[] = []
  for (const p of parts) {
    const last = lines[lines.length - 1]
    if (last && Math.abs(last.baseline - p.baseline) <= Math.max(1.5, p.h * 0.3)) {
      // 같은 줄: 간격이 좁으면 병합, 아니면 새 구간
      if (p.x0 - last.x1 <= Math.max(3, p.h * 0.6)) {
        last.x1 = Math.max(last.x1, p.x1)
        last.h = Math.max(last.h, p.h)
        continue
      }
    }
    lines.push({ ...p })
  }
  return lines
}

/** 취소선: 각 줄 중앙 높이에 수평선 */
export function strikeLinesFor(boxes: TextBox[], sel: Rect): [number, number, number, number][] {
  return spansInRect(boxes, sel).map((s) => {
    const y = s.baseline + s.h * 0.3
    return [s.x0, y, s.x1, y] as [number, number, number, number]
  })
}

/** 형광펜: 각 줄 글자 높이만큼 칠하기 */
export function highlightRectsFor(boxes: TextBox[], sel: Rect): Rect[] {
  return spansInRect(boxes, sel).map((s) => normRect(s.x0, s.baseline - s.h * 0.24, s.x1, s.baseline + s.h * 0.88))
}
