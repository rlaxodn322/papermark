import { BlendMode, LineCapStyle, PDFDocument, degrees, rgb, type PDFPage, type RGB } from 'pdf-lib'
import type { Annotation, Pt } from '../types'
import { renderCheckPng, renderNotePng, renderNumberPng, renderStampPng, renderTextPng, type Png } from './canvasArt'

function col(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return rgb(0.87, 0.11, 0.11)
  const n = parseInt(m[1], 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/**
 * 페이지 회전(R)에 따른 "화면 아래쪽" 방향의 사용자 공간 단위벡터.
 * 이미지(글자) 주석을 회전된 페이지에서도 똑바로 세우기 위해 필요하다.
 */
const DOWN: Record<number, Pt> = {
  0: [0, -1],
  90: [1, 0],
  180: [0, 1],
  270: [-1, 0],
}

async function drawPng(pdfDoc: PDFDocument, page: PDFPage, png: Png, x: number, yTop: number, rot: number) {
  const img = await pdfDoc.embedPng(png.dataUrl)
  const d = DOWN[rot] ?? DOWN[0]
  // pdf-lib 은 (x,y) 를 이미지 좌하단으로 보고 그 점을 중심으로 회전시킨다.
  page.drawImage(img, {
    x: x + d[0] * png.h,
    y: yTop + d[1] * png.h,
    width: png.w,
    height: png.h,
    rotate: degrees(rot),
  })
}

function drawArrow(page: PDFPage, from: Pt, to: Pt, width: number, color: RGB) {
  page.drawLine({ start: { x: from[0], y: from[1] }, end: { x: to[0], y: to[1] }, thickness: width, color, lineCap: LineCapStyle.Round })
  const ang = Math.atan2(to[1] - from[1], to[0] - from[0])
  const len = Math.max(6, width * 4.5)
  for (const s of [1, -1]) {
    const a = ang + Math.PI + s * 0.42
    page.drawLine({
      start: { x: to[0], y: to[1] },
      end: { x: to[0] + Math.cos(a) * len, y: to[1] + Math.sin(a) * len },
      thickness: width,
      color,
      lineCap: LineCapStyle.Round,
    })
  }
}

async function drawAnnot(pdfDoc: PDFDocument, page: PDFPage, a: Annotation, rot: number) {
  const color = col(a.color)
  switch (a.kind) {
    case 'strike':
      for (const l of a.lines) {
        page.drawLine({ start: { x: l[0], y: l[1] }, end: { x: l[2], y: l[3] }, thickness: a.width, color, lineCap: LineCapStyle.Butt })
      }
      break

    case 'highlight':
      for (const r of a.rects) {
        page.drawRectangle({
          x: r.x,
          y: r.y,
          width: r.w,
          height: r.h,
          color,
          opacity: 0.42,
          blendMode: BlendMode.Multiply,
        })
      }
      break

    case 'pen':
      for (let i = 1; i < a.points.length; i++) {
        const p = a.points[i - 1]
        const q = a.points[i]
        page.drawLine({ start: { x: p[0], y: p[1] }, end: { x: q[0], y: q[1] }, thickness: a.width, color, lineCap: LineCapStyle.Round })
      }
      if (a.points.length === 1) {
        const p = a.points[0]
        page.drawCircle({ x: p[0], y: p[1], size: a.width / 2, color })
      }
      break

    case 'rect':
      page.drawRectangle({ x: a.rect.x, y: a.rect.y, width: a.rect.w, height: a.rect.h, borderColor: color, borderWidth: a.width })
      break

    case 'ellipse':
      page.drawEllipse({
        x: a.rect.x + a.rect.w / 2,
        y: a.rect.y + a.rect.h / 2,
        xScale: Math.max(0.1, a.rect.w / 2),
        yScale: Math.max(0.1, a.rect.h / 2),
        borderColor: color,
        borderWidth: a.width,
      })
      break

    case 'cover':
      page.drawRectangle({
        x: a.rect.x,
        y: a.rect.y,
        width: a.rect.w,
        height: a.rect.h,
        color: rgb(1, 1, 1),
        borderColor: color,
        borderWidth: a.width,
      })
      break

    case 'arrow':
      drawArrow(page, a.from, a.to, a.width, color)
      break

    case 'text':
      await drawPng(pdfDoc, page, renderTextPng(a), a.x, a.y, rot)
      break
    case 'note':
      await drawPng(pdfDoc, page, renderNotePng(a), a.x, a.y, rot)
      break
    case 'stamp':
      await drawPng(pdfDoc, page, renderStampPng(a), a.x, a.y, rot)
      break
    case 'number':
      await drawPng(pdfDoc, page, renderNumberPng(a), a.x, a.y, rot)
      break
    case 'check':
      await drawPng(pdfDoc, page, renderCheckPng(a), a.x, a.y, rot)
      break
  }
}

/**
 * 원본 바이트 위에 주석만 얹은 **새 PDF 바이트**를 만든다. 원본 파일은 건드리지 않는다.
 */
export async function buildAnnotatedPdf(bytes: Uint8Array, annots: Annotation[]): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })

  const byPage = new Map<number, Annotation[]>()
  for (const a of annots) {
    if (a.page < 1 || a.page > pdfDoc.getPageCount()) continue
    const list = byPage.get(a.page)
    if (list) list.push(a)
    else byPage.set(a.page, [a])
  }

  for (const [pageNum, list] of byPage) {
    const page = pdfDoc.getPage(pageNum - 1)
    const rot = ((Math.round(page.getRotation().angle / 90) * 90) % 360 + 360) % 360
    for (const a of list) await drawAnnot(pdfDoc, page, a, rot)
  }

  return pdfDoc.save({ useObjectStreams: false })
}

/** "계산서.pdf" → "계산서_review.pdf" */
export function reviewFileName(name: string, suffix = '_review'): string {
  const base = name.replace(/\.pdf$/i, '')
  return `${base}${suffix}.pdf`
}
