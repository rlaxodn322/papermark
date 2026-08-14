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

/** 모달 창 종류 */
export type DialogKind = 'scan' | 'watch' | 'merge'

/** 스캔 폴더 감시 상태 */
export interface WatchState {
  /** 감시 중인 폴더 (지정만 하고 감시는 꺼둘 수 있다) */
  dir: string | null
  on: boolean
  /** 새 파일이 오면 현재 문서 뒤에 붙일지 (false 면 새 문서로 연다) */
  append: boolean
  /** 마지막으로 받은 파일 이름 — 감시 창에 표시 */
  last: string | null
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
  dialog: DialogKind | null
  watch: WatchState
  /** 이 PC 에 스캐너가 등록돼 있는지 (null = 아직 확인 전) */
  hasScanner: boolean | null

  /**
   * 문서 교체.
   * keepAnnots 를 주면 주석·실행취소 기록을 유지한다 — 페이지를 **뒤에** 붙이는
   * 병합 전용이다. 앞이나 중간에 끼우면 주석의 page 번호가 밀리므로 쓰면 안 된다.
   */
  setDoc(d: DocState | null, keepAnnots?: boolean): void
  setDialog(d: DialogKind | null): void
  setWatch(p: Partial<WatchState>): void
  setHasScanner(v: boolean): void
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
  dialog: null,
  watch: { dir: null, on: false, append: false, last: null },
  hasScanner: null,

  setDoc: (d, keepAnnots = false) =>
    set(() =>
      keepAnnots
        ? // 뒤에 붙인 경우: 1~N 페이지 번호가 그대로라 주석을 손댈 필요가 없다.
          //   아직 파일로 저장되지 않은 상태이므로 dirty 를 세운다.
          { doc: d, selected: null, dirty: true, scrollReq: null }
        : {
            doc: d,
            annots: [],
            past: [],
            future: [],
            selected: null,
            page: 1,
            dirty: false,
            scrollReq: null,
          }
    ),

  setDialog: (d) => set({ dialog: d }),
  setWatch: (p) => set((s) => ({ watch: { ...s.watch, ...p } })),
  setHasScanner: (v) => set({ hasScanner: v }),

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
