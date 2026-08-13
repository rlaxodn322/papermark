import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import type { Annotation, Pt, Rect } from '../types'
import { annotBBox, anchoredSize, hitTest, newId, normRect, todayISO, translateAnnot } from '../measure'
import { getTextBoxes, highlightRectsFor, strikeLinesFor, type TextBox } from '../pdf/textLayer'
import { AnnotLayer, type Draft } from './AnnotLayer'
import { getHandles, resizeRect, type HandleKey } from './handles'

interface Props {
  pageNum: number
}

type Drag =
  | { type: 'marquee'; kind: 'strike' | 'highlight' | 'cover'; start: Pt }
  | { type: 'shape'; kind: 'rect' | 'ellipse'; start: Pt }
  | { type: 'pen' }
  | { type: 'arrow'; start: Pt }
  | { type: 'move'; id: string; startU: Pt; orig: Annotation; moved: boolean }
  | { type: 'resize'; id: string; key: HandleKey; orig: Annotation; moved: boolean }

interface Editor {
  id?: string
  kind: 'text' | 'note'
  ux: number
  uy: number
  text: string
  size: number
  color: string
}

const MIN_DRAG = 2 // pt

export function PageView({ pageNum }: Props) {
  const doc = useStore((s) => s.doc)!
  const scale = useStore((s) => s.scale)
  const tool = useStore((s) => s.tool)
  const style = useStore((s) => s.style)
  const allAnnots = useStore((s) => s.annots)
  const selected = useStore((s) => s.selected)

  const size = doc.sizes[pageNum - 1]
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pageRef = useRef<any>(null)
  const taskRef = useRef<any>(null)
  const dragRef = useRef<Drag | null>(null)
  const textBoxesRef = useRef<TextBox[]>([])

  const [near, setNear] = useState(false)
  const [vp, setVp] = useState<any>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [editor, setEditorState] = useState<Editor | null>(null)
  /**
   * pointerdown 과 textarea 의 blur 가 연달아 발생하므로, 확정 여부를 ref 로 즉시 잠근다.
   * (state 갱신은 비동기라 같은 내용이 두 번 추가될 수 있음)
   */
  const editorRef = useRef<Editor | null>(null)
  const editorElRef = useRef<HTMLTextAreaElement>(null)
  /** 입력창이 한 번이라도 포커스를 받았는지. 받은 적 없는 blur 는 무시한다. */
  const editorFocusedRef = useRef(false)
  const setEditor = useCallback((e: Editor | null) => {
    editorRef.current = e
    setEditorState(e)
  }, [])
  /** 입력창을 새로 여는 경우에만 포커스 이력을 초기화한다(타이핑 중에는 유지). */
  /**
   * 편집 세션 번호. 확정과 동시에 새 입력창을 여는 경우 editor 는 계속 non-null 이라
   * "열림/닫힘" 만으로는 포커스 effect 가 다시 돌지 않는다. 세션이 바뀔 때마다 증가시킨다.
   */
  const [editorSeq, setEditorSeq] = useState(0)
  const beginEditor = useCallback(
    (e: Editor) => {
      editorFocusedRef.current = false
      setEditor(e)
      setEditorSeq((n) => n + 1)
    },
    [setEditor]
  )

  /**
   * autoFocus 만으로는 부족하다. 실제 클릭에서는 pointerdown 으로 입력창이 만들어진 뒤
   * 이어지는 mousedown 의 기본 동작이 포커스를 <body> 로 옮겨 버려 곧바로 blur 된다.
   * 브라우저의 기본 포커스 처리가 끝난 다음 프레임에 직접 포커스를 준다.
   */
  const editorOpen = editor !== null
  useEffect(() => {
    if (!editorOpen) return
    // textarea 가 재사용되면 focus 이벤트가 오지 않으므로, 포커스를 잡은 사실을
    // 직접 기록해 둔다. 이게 있어야 나중의 blur 로 내용이 확정된다.
    const grab = () => {
      const el = editorElRef.current
      if (!el) return
      el.focus()
      if (document.activeElement === el) editorFocusedRef.current = true
    }
    const id = requestAnimationFrame(grab)
    // 다른 프로그램에 갔다가 돌아오면 이어서 입력할 수 있게 다시 포커스를 준다
    window.addEventListener('focus', grab)
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('focus', grab)
    }
  }, [editorOpen, editorSeq])

  const annots = useMemo(() => allAnnots.filter((a) => a.page === pageNum), [allAnnots, pageNum])

  const w = size.w * scale
  const h = size.h * scale

  // ── 화면 근처에 오면 페이지 로드 ──────────────────────────────────────────
  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '800px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!near) return
    let dead = false
    doc.pdf.getPage(pageNum).then((p: any) => {
      if (dead) return
      pageRef.current = p
      setVp(p.getViewport({ scale }))
    })
    getTextBoxes(doc.pdf, pageNum).then((b) => {
      if (!dead) textBoxesRef.current = b
    })
    return () => {
      dead = true
    }
  }, [near, doc, pageNum, scale])

  // ── 캔버스 렌더 ───────────────────────────────────────────────────────────
  useEffect(() => {
    const page = pageRef.current
    const canvas = canvasRef.current
    if (!vp || !page || !canvas) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.floor(vp.width * dpr)
    canvas.height = Math.floor(vp.height * dpr)
    canvas.style.width = `${vp.width}px`
    canvas.style.height = `${vp.height}px`

    if (taskRef.current) {
      try {
        taskRef.current.cancel()
      } catch {
        /* noop */
      }
    }
    const task = page.render({
      canvasContext: canvas.getContext('2d')!,
      viewport: vp,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
    })
    taskRef.current = task
    task.promise.catch(() => {})
    return () => {
      try {
        task.cancel()
      } catch {
        /* noop */
      }
    }
  }, [vp])

  // ── 좌표 변환 ─────────────────────────────────────────────────────────────
  const toUser = useCallback(
    (e: { clientX: number; clientY: number }): Pt => {
      const r = hostRef.current!.getBoundingClientRect()
      const [x, y] = vp.convertToPdfPoint(e.clientX - r.left, e.clientY - r.top)
      return [x, y]
    },
    [vp]
  )

  const toViewport = useCallback((ux: number, uy: number): Pt => vp.convertToViewportPoint(ux, uy) as Pt, [vp])

  // ── 텍스트 편집기 ─────────────────────────────────────────────────────────
  const commitEditor = useCallback(() => {
    const ed = editorRef.current
    if (!ed) return
    setEditor(null)
    const st = useStore.getState()
    const text = ed.text.replace(/\s+$/, '')
    if (!text) {
      if (ed.id) st.remove(ed.id)
      return
    }
    if (ed.id) {
      st.patch(ed.id, { text, size: ed.size, color: ed.color } as any)
    } else {
      const base = { id: newId(), page: pageNum, color: ed.color, x: ed.ux, y: ed.uy, text, size: ed.size }
      st.add(ed.kind === 'text' ? ({ ...base, kind: 'text' } as Annotation) : ({ ...base, kind: 'note', color: '#fff2a8' } as Annotation))
    }
  }, [pageNum, setEditor])

  const openEditor = useCallback(
    (a: Annotation) => {
      if (a.kind !== 'text' && a.kind !== 'note') return
      beginEditor({ id: a.id, kind: a.kind, ux: a.x, uy: a.y, text: a.text, size: a.size, color: a.color })
    },
    [beginEditor]
  )

  // ── 포인터 처리 ───────────────────────────────────────────────────────────
  const placeAnchored = (ux: number, uy: number) => {
    const st = useStore.getState()
    const common = { id: newId(), page: pageNum }
    if (tool === 'number') {
      st.add({ ...common, kind: 'number', x: ux, y: uy, n: st.nextNumber(), size: 16, color: style.stroke } as Annotation)
    } else if (tool === 'check') {
      st.add({ ...common, kind: 'check', x: ux, y: uy, size: 14, checked: true, color: style.stroke } as Annotation)
    } else if (tool === 'stamp') {
      st.add({
        ...common,
        kind: 'stamp',
        x: ux,
        y: uy,
        label: style.stampLabel,
        size: 16,
        withDate: style.stampDate,
        date: todayISO(),
        color: style.stroke,
      } as Annotation)
    }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (!vp || e.button !== 0) return
    // 편집 중이면 먼저 확정한다. 여기서 return 하지 않기 때문에 텍스트/메모 도구로
    // 여러 곳에 연달아 적을 때 "확정용 클릭 한 번 + 시작용 클릭 한 번" 이 필요 없다.
    // state 가 아니라 ref 를 본다 — 방금 닫힌 직후에는 state 가 아직 갱신되지 않는다.
    if (editorRef.current) commitEditor()
    const [ux, uy] = toUser(e)
    const st = useStore.getState()

    if (tool === 'select') {
      const sel = annots.find((a) => a.id === selected)
      // 1) 리사이즈 핸들
      if (sel) {
        const r = hostRef.current!.getBoundingClientRect()
        const vx = e.clientX - r.left
        const vy = e.clientY - r.top
        const hit = getHandles(sel, vp).find((hd) => Math.abs(hd.vx - vx) <= 7 && Math.abs(hd.vy - vy) <= 7)
        if (hit) {
          dragRef.current = { type: 'resize', id: sel.id, key: hit.key, orig: sel, moved: false }
          hostRef.current!.setPointerCapture(e.pointerId)
          return
        }
      }
      // 2) 주석 선택 / 이동
      const tol = 5 / scale
      for (let i = annots.length - 1; i >= 0; i--) {
        const a = annots[i]
        if (hitTest(a, ux, uy, tol)) {
          st.select(a.id)
          dragRef.current = { type: 'move', id: a.id, startU: [ux, uy], orig: a, moved: false }
          hostRef.current!.setPointerCapture(e.pointerId)
          return
        }
      }
      st.select(null)
      return
    }

    st.select(null)

    switch (tool) {
      case 'strike':
      case 'highlight':
      case 'cover':
        dragRef.current = { type: 'marquee', kind: tool, start: [ux, uy] }
        setDraft({ mode: 'marquee', kind: tool, rect: normRect(ux, uy, ux, uy) })
        break
      case 'rect':
      case 'ellipse':
        dragRef.current = { type: 'shape', kind: tool, start: [ux, uy] }
        setDraft({ mode: 'shape', kind: tool, rect: normRect(ux, uy, ux, uy), color: style.stroke, width: style.width })
        break
      case 'pen':
        dragRef.current = { type: 'pen' }
        setDraft({ mode: 'pen', points: [[ux, uy]], color: style.stroke, width: style.width })
        break
      case 'arrow':
        dragRef.current = { type: 'arrow', start: [ux, uy] }
        setDraft({ mode: 'arrow', from: [ux, uy], to: [ux, uy], color: style.stroke, width: style.width })
        break
      case 'text':
        beginEditor({ kind: 'text', ux, uy, text: '', size: style.textSize, color: style.textColor })
        break
      case 'note':
        beginEditor({ kind: 'note', ux, uy, text: '', size: 11, color: '#fff2a8' })
        break
      case 'number':
      case 'check':
      case 'stamp':
        placeAnchored(ux, uy)
        break
    }
    if (dragRef.current) hostRef.current!.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d || !vp) return
    const [ux, uy] = toUser(e)
    const st = useStore.getState()

    switch (d.type) {
      case 'marquee':
        setDraft({ mode: 'marquee', kind: d.kind, rect: normRect(d.start[0], d.start[1], ux, uy) })
        break
      case 'shape':
        setDraft({ mode: 'shape', kind: d.kind, rect: normRect(d.start[0], d.start[1], ux, uy), color: style.stroke, width: style.width })
        break
      case 'pen':
        setDraft((prev) => {
          if (prev?.mode !== 'pen') return prev
          const last = prev.points[prev.points.length - 1]
          if (Math.hypot(ux - last[0], uy - last[1]) < 1.2 / scale) return prev
          return { ...prev, points: [...prev.points, [ux, uy]] }
        })
        break
      case 'arrow':
        setDraft({ mode: 'arrow', from: d.start, to: [ux, uy], color: style.stroke, width: style.width })
        break
      case 'move': {
        const dx = ux - d.startU[0]
        const dy = uy - d.startU[1]
        if (!d.moved) {
          if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return
          d.moved = true
          st.pushHistory()
        }
        st.setAnnots(st.annots.map((a) => (a.id === d.id ? translateAnnot(d.orig, dx, dy) : a)))
        break
      }
      case 'resize': {
        if (!d.moved) {
          d.moved = true
          st.pushHistory()
        }
        const orig = d.orig
        if (orig.kind === 'rect' || orig.kind === 'ellipse' || orig.kind === 'cover') {
          const rect = resizeRect(orig.rect, d.key, ux, uy)
          st.setAnnots(st.annots.map((a) => (a.id === d.id ? ({ ...orig, rect } as Annotation) : a)))
        } else if (orig.kind === 'arrow') {
          const next = d.key === 'from' ? { ...orig, from: [ux, uy] as Pt } : { ...orig, to: [ux, uy] as Pt }
          st.setAnnots(st.annots.map((a) => (a.id === d.id ? (next as Annotation) : a)))
        }
        break
      }
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current
    dragRef.current = null
    try {
      hostRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* noop */
    }
    if (!d || !vp) return

    const st = useStore.getState()
    const [ux, uy] = toUser(e)
    const common = { id: newId(), page: pageNum }

    if (d.type === 'marquee') {
      const rect = normRect(d.start[0], d.start[1], ux, uy)
      setDraft(null)
      if (rect.w < MIN_DRAG && rect.h < MIN_DRAG) return

      if (d.kind === 'cover') {
        st.add({ ...common, kind: 'cover', rect, width: 1, color: style.stroke } as Annotation)
        return
      }
      const boxes = textBoxesRef.current
      if (d.kind === 'strike') {
        let lines = strikeLinesFor(boxes, rect)
        if (!lines.length) {
          // 텍스트가 없는(스캔) PDF: 드래그 중앙에 직선
          const y = rect.y + rect.h / 2
          lines = [[rect.x, y, rect.x + rect.w, y]]
        }
        st.add({ ...common, kind: 'strike', lines, width: style.width, color: style.stroke } as Annotation)
      } else {
        let rects: Rect[] = highlightRectsFor(boxes, rect)
        if (!rects.length) rects = [rect]
        st.add({ ...common, kind: 'highlight', rects, color: style.highlight } as Annotation)
      }
      return
    }

    if (d.type === 'shape') {
      const rect = normRect(d.start[0], d.start[1], ux, uy)
      setDraft(null)
      if (rect.w < MIN_DRAG || rect.h < MIN_DRAG) return
      st.add({ ...common, kind: d.kind, rect, width: style.width, color: style.stroke } as Annotation)
      return
    }

    if (d.type === 'pen') {
      const pts = draft?.mode === 'pen' ? draft.points : []
      setDraft(null)
      if (pts.length < 2) return
      st.add({ ...common, kind: 'pen', points: pts, width: style.width, color: style.stroke } as Annotation)
      return
    }

    if (d.type === 'arrow') {
      setDraft(null)
      if (Math.hypot(ux - d.start[0], uy - d.start[1]) < MIN_DRAG * 2) return
      st.add({ ...common, kind: 'arrow', from: d.start, to: [ux, uy], width: style.width, color: style.stroke } as Annotation)
      return
    }
  }

  const onDoubleClick = (e: React.MouseEvent) => {
    if (!vp || tool !== 'select') return
    const [ux, uy] = toUser(e)
    const tol = 5 / scale
    for (let i = annots.length - 1; i >= 0; i--) {
      const a = annots[i]
      if (!hitTest(a, ux, uy, tol)) continue
      if (a.kind === 'text' || a.kind === 'note') openEditor(a)
      else if (a.kind === 'check') useStore.getState().patch(a.id, { checked: !a.checked } as any)
      return
    }
  }

  // 편집기 화면 위치
  const editorPos = editor && vp ? toViewport(editor.ux, editor.uy) : null
  const editorSize = editor
    ? anchoredSize({
        kind: editor.kind,
        text: editor.text || ' ',
        size: editor.size,
        x: 0,
        y: 0,
        id: '',
        page: 0,
        color: editor.color,
      } as Annotation)
    : null

  return (
    <div className="pm-page-wrap" data-page={pageNum}>
      <div className="pm-page-no">{pageNum}</div>
      <div
        ref={hostRef}
        className={`pm-page pm-tool-${tool}`}
        style={{ width: w, height: h }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        /* 페이지를 클릭했을 때 브라우저가 포커스를 옮기지 않도록 막는다.
           (입력창 안을 클릭한 경우는 캐럿 이동이 필요하므로 예외) */
        onMouseDown={(e) => {
          if (!(e.target as HTMLElement).closest('.pm-editor')) e.preventDefault()
        }}
      >
        <canvas ref={canvasRef} className="pm-canvas" />
        {vp && (
          <AnnotLayer
            /* 편집 중인 주석은 textarea 와 겹치지 않도록 잠시 숨긴다 */
            annots={editor?.id ? annots.filter((a) => a.id !== editor.id) : annots}
            vp={vp}
            scale={scale}
            selectedId={selected}
            draft={draft}
          />
        )}

        {editor && editorPos && editorSize && (
          <textarea
            ref={editorElRef}
            className="pm-editor"
            autoFocus
            spellCheck={false}
            value={editor.text}
            /* 입력창 안의 클릭이 페이지의 "다른 곳 클릭 = 확정" 처리로 새지 않게 한다 */
            onPointerDown={(ev) => ev.stopPropagation()}
            onPointerUp={(ev) => ev.stopPropagation()}
            onDoubleClick={(ev) => ev.stopPropagation()}
            onFocus={() => {
              editorFocusedRef.current = true
            }}
            style={{
              left: editorPos[0],
              top: editorPos[1],
              width: Math.max(90, (editorSize.w + 12) * scale),
              height: Math.max(editor.size * 1.6 * scale, (editorSize.h + 8) * scale),
              fontSize: editor.size * scale,
              lineHeight: `${editor.size * scale * 1.35}px`,
              color: editor.kind === 'note' ? '#3f3200' : editor.color,
              background: editor.kind === 'note' ? '#fff9d6' : 'rgba(255,255,255,.94)',
            }}
            onChange={(ev) => setEditor({ ...editor, text: ev.target.value })}
            onBlur={() => {
              // 포커스를 받아 본 적 없는 blur 는 무시 — 열자마자 닫히는 것을 막는다
              if (!editorFocusedRef.current) return
              // 다른 프로그램으로 전환해서 생긴 blur 도 무시 — 작성 중이던 내용을 지키기 위해
              if (!document.hasFocus()) return
              commitEditor()
            }}
            onKeyDown={(ev) => {
              ev.stopPropagation()
              if (ev.key === 'Escape') {
                ev.preventDefault()
                setEditor(null)
              } else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
                ev.preventDefault()
                commitEditor()
              }
            }}
          />
        )}
      </div>
    </div>
  )
}

/** 댓글 패널에서 특정 주석으로 이동할 때 쓰는 보조 함수 */
export function annotScrollY(a: Annotation): number {
  return annotBBox(a).y
}
