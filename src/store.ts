import { create } from 'zustand'
import type { Annotation, Tool } from './types'

export interface PageSize {
  w: number
  h: number
}

export interface DocState {
  name: string
  /** Electron 에서 연 경우 원본 파일 경로 */
  path?: string
  /** 원본 바이트 — 절대 수정하지 않는다. 저장 시 이 원본 위에 주석만 얹는다. */
  bytes: Uint8Array
  /** pdf.js PDFDocumentProxy */
  pdf: any
  numPages: number
  /** scale=1 기준 각 페이지 표시 크기 (회전 반영) */
  sizes: PageSize[]
}

export interface Style {
  stroke: string
  width: number
  highlight: string
  textColor: string
  textSize: number
  stampLabel: string
  stampDate: boolean
}

export interface ScrollReq {
  page: number
  /** 사용자 공간 y (없으면 페이지 상단) */
  y?: number
  nonce: number
}

interface Store {
  doc: DocState | null
  annots: Annotation[]
  past: Annotation[][]
  future: Annotation[][]
  tool: Tool
  style: Style
  scale: number
  /** 현재 화면에 보이는 페이지 번호 (1-base) */
  page: number
  selected: string | null
  panelOpen: boolean
  dirty: boolean
  busy: string | null
  scrollReq: ScrollReq | null

  setDoc(d: DocState | null): void
  setTool(t: Tool): void
  setStyle(p: Partial<Style>): void
  setScale(s: number): void
  setPage(p: number): void
  select(id: string | null): void
  setPanelOpen(v: boolean): void
  setBusy(v: string | null): void
  requestScroll(page: number, y?: number): void
  markSaved(path?: string): void

  /** 되돌리기 지점을 만든다. 드래그 시작 시 1회만 호출. */
  pushHistory(): void
  /** 히스토리 없이 주석 배열 교체 (드래그 중 갱신) */
  setAnnots(next: Annotation[]): void
  /** pushHistory + setAnnots */
  commit(next: Annotation[]): void
  add(a: Annotation): void
  patch(id: string, p: Partial<Annotation> | ((a: Annotation) => Annotation)): void
  /** 히스토리를 쌓지 않는 갱신 (타이핑처럼 연속되는 변경용) */
  patchLive(id: string, p: Partial<Annotation>): void
  remove(id: string): void
  clearPage(page: number): void
  undo(): void
  redo(): void
  nextNumber(): number
}

const HISTORY_LIMIT = 200

export const DEFAULT_STYLE: Style = {
  stroke: '#e11d1d',
  width: 2,
  highlight: '#ffe600',
  textColor: '#111827',
  textSize: 14,
  stampLabel: '확인',
  stampDate: true,
}

/** 도구를 바꿀 때 자연스러운 기본 색으로 맞춰준다. */
function styleForTool(tool: Tool, s: Style): Style {
  if (tool === 'strike') return { ...s, stroke: '#e11d1d' }
  return s
}

export const useStore = create<Store>((set, get) => ({
  doc: null,
  annots: [],
  past: [],
  future: [],
  tool: 'select',
  style: { ...DEFAULT_STYLE },
  scale: 1.25,
  page: 1,
  selected: null,
  panelOpen: true,
  dirty: false,
  busy: null,
  scrollReq: null,

  setDoc: (d) =>
    set({
      doc: d,
      annots: [],
      past: [],
      future: [],
      selected: null,
      page: 1,
      dirty: false,
      scrollReq: null,
    }),

  setTool: (t) => set((s) => ({ tool: t, style: styleForTool(t, s.style), selected: t === 'select' ? s.selected : null })),
  setStyle: (p) => set((s) => ({ style: { ...s.style, ...p } })),
  setScale: (v) => set({ scale: Math.min(5, Math.max(0.2, Math.round(v * 100) / 100)) }),
  setPage: (p) => set({ page: p }),
  select: (id) => set({ selected: id }),
  setPanelOpen: (v) => set({ panelOpen: v }),
  setBusy: (v) => set({ busy: v }),
  requestScroll: (page, y) => set((s) => ({ scrollReq: { page, y, nonce: (s.scrollReq?.nonce ?? 0) + 1 } })),
  markSaved: (path) => set((s) => ({ dirty: false, doc: s.doc ? { ...s.doc, path: path ?? s.doc.path } : s.doc })),

  pushHistory: () =>
    set((s) => ({
      past: [...s.past, s.annots].slice(-HISTORY_LIMIT),
      future: [],
    })),

  setAnnots: (next) => set({ annots: next, dirty: true }),

  commit: (next) => {
    get().pushHistory()
    set({ annots: next, dirty: true })
  },

  add: (a) => {
    get().pushHistory()
    set((s) => ({ annots: [...s.annots, a], dirty: true, selected: a.id }))
  },

  patch: (id, p) => {
    get().pushHistory()
    set((s) => ({
      annots: s.annots.map((a) => (a.id === id ? (typeof p === 'function' ? p(a) : ({ ...a, ...p } as Annotation)) : a)),
      dirty: true,
    }))
  },

  patchLive: (id, p) =>
    set((s) => ({
      annots: s.annots.map((a) => (a.id === id ? ({ ...a, ...p } as Annotation) : a)),
      dirty: true,
    })),

  remove: (id) => {
    get().pushHistory()
    set((s) => ({
      annots: s.annots.filter((a) => a.id !== id),
      selected: s.selected === id ? null : s.selected,
      dirty: true,
    }))
  },

  clearPage: (page) => {
    get().pushHistory()
    set((s) => ({ annots: s.annots.filter((a) => a.page !== page), selected: null, dirty: true }))
  },

  undo: () =>
    set((s) => {
      if (!s.past.length) return s
      const prev = s.past[s.past.length - 1]
      return {
        annots: prev,
        past: s.past.slice(0, -1),
        future: [s.annots, ...s.future].slice(0, HISTORY_LIMIT),
        selected: null,
        dirty: true,
      }
    }),

  redo: () =>
    set((s) => {
      if (!s.future.length) return s
      const next = s.future[0]
      return {
        annots: next,
        past: [...s.past, s.annots].slice(-HISTORY_LIMIT),
        future: s.future.slice(1),
        selected: null,
        dirty: true,
      }
    }),

  nextNumber: () => {
    const ns = get().annots.filter((a) => a.kind === 'number') as { n: number }[]
    return ns.reduce((m, a) => Math.max(m, a.n), 0) + 1
  },
}))
