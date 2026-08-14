import { PDFDocument } from 'pdf-lib'

/**
 * PDF 병합.
 *
 * 주의: pdf-lib 의 copyPages 는 **페이지 내용만** 옮긴다.
 * 책갈피(목차) · 입력폼(AcroForm) · 하이퍼링크는 결과물에서 사라진다.
 * 검토용 문서에서는 무해하지만, 원본을 대체할 목적으로 쓰면 안 된다.
 */

export class MergeError extends Error {}

/** 페이지 선택이 붙은 병합 대상 */
export interface MergeItem {
  bytes: Uint8Array
  /** 0-base 페이지 인덱스. 비우면 전체 */
  indices?: number[]
  /** 오류 메시지에 쓸 이름 */
  name?: string
}

async function load(bytes: Uint8Array, name?: string): Promise<PDFDocument> {
  try {
    // ignoreEncryption 을 켜지 않는다 — 암호가 걸린 PDF 는 내용 스트림을 풀 수 없어
    // 그대로 합치면 깨진 페이지가 만들어진다. 여기서 걸러 사용자에게 알린다.
    return await PDFDocument.load(bytes)
  } catch (e: any) {
    const label = name ? `"${name}" ` : ''
    if (/encrypt/i.test(String(e?.message ?? e))) {
      throw new MergeError(`${label}암호가 걸린 PDF 는 합칠 수 없습니다.`)
    }
    throw new MergeError(`${label}PDF 를 읽지 못했습니다.\n${e?.message ?? e}`)
  }
}

/** 여러 PDF 를 순서대로 이어 붙인 새 바이트를 만든다. */
export async function mergePdfs(items: MergeItem[]): Promise<Uint8Array> {
  if (!items.length) throw new MergeError('합칠 PDF 가 없습니다.')

  const out = await PDFDocument.create()
  for (const it of items) {
    const src = await load(it.bytes, it.name)
    const all = src.getPageIndices()
    const want = it.indices?.length ? it.indices.filter((i) => i >= 0 && i < all.length) : all
    if (!want.length) continue
    const pages = await out.copyPages(src, want)
    for (const p of pages) out.addPage(p)
  }

  if (out.getPageCount() === 0) throw new MergeError('선택된 페이지가 없습니다.')
  return out.save({ useObjectStreams: false })
}

/** 바이트 배열 두 개를 그냥 이어 붙이는 축약형 */
export function mergeBytes(list: Uint8Array[]): Promise<Uint8Array> {
  return mergePdfs(list.map((bytes) => ({ bytes })))
}

/** 페이지 수만 빠르게 센다 (병합 창 목록 표시용) */
export async function countPages(bytes: Uint8Array, name?: string): Promise<number> {
  return (await load(bytes, name)).getPageCount()
}

/**
 * "1-3,5" → [0,1,2,4] (0-base). 빈 문자열이면 null(=전체).
 * 잘못된 범위는 조용히 버린다.
 */
export function parseRange(text: string, pageCount: number): number[] | null {
  const t = text.trim()
  if (!t) return null
  const out: number[] = []
  for (const part of t.split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part)
    if (!m) continue
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : a
    const [lo, hi] = a <= b ? [a, b] : [b, a]
    for (let i = lo; i <= hi; i++) {
      if (i >= 1 && i <= pageCount && !out.includes(i - 1)) out.push(i - 1)
    }
  }
  return out
}

/** "계산서.pdf" → "계산서_외1건.pdf", 다시 붙이면 "_외2건" */
export function appendedName(name: string): string {
  const base = name.replace(/\.pdf$/i, '')
  const m = /^(.*)_외(\d+)건$/.exec(base)
  if (m) return `${m[1]}_외${Number(m[2]) + 1}건.pdf`
  return `${base}_외1건.pdf`
}
