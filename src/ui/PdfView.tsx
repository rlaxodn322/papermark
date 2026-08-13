import { useEffect, useLayoutEffect, useRef } from 'react'
import { useStore } from '../store'
import { PageView } from './PageView'

export function PdfView() {
  const doc = useStore((s) => s.doc)!
  const scale = useStore((s) => s.scale)
  const scrollReq = useStore((s) => s.scrollReq)
  const setPage = useStore((s) => s.setPage)
  const scrollerRef = useRef<HTMLDivElement>(null)

  // 현재 보이는 페이지 추적 (상태바 표시용)
  useEffect(() => {
    const root = scrollerRef.current
    if (!root) return
    const io = new IntersectionObserver(
      (entries) => {
        let best: { n: number; ratio: number } | null = null
        for (const e of entries) {
          if (!e.isIntersecting) continue
          const n = Number((e.target as HTMLElement).dataset.page)
          if (!best || e.intersectionRatio > best.ratio) best = { n, ratio: e.intersectionRatio }
        }
        if (best) setPage(best.n)
      },
      { root, threshold: [0.05, 0.3, 0.6] }
    )
    root.querySelectorAll('.pm-page-wrap').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [doc, setPage])

  // 확대/축소 시 화면 중앙 유지
  const prevScale = useRef(scale)
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (!el || prevScale.current === scale) return
    const k = scale / prevScale.current
    prevScale.current = scale
    const cy = el.scrollTop + el.clientHeight / 2
    const cx = el.scrollLeft + el.clientWidth / 2
    el.scrollTop = cy * k - el.clientHeight / 2
    el.scrollLeft = cx * k - el.clientWidth / 2
  }, [scale])

  // 댓글 패널 → 해당 주석 위치로 이동
  useEffect(() => {
    if (!scrollReq) return
    const el = scrollerRef.current
    if (!el) return
    const target = el.querySelector<HTMLElement>(`.pm-page-wrap[data-page="${scrollReq.page}"]`)
    if (!target) return
    const size = doc.sizes[scrollReq.page - 1]
    let offset = 0
    if (scrollReq.y != null && size) {
      // 사용자 공간 y(아래가 0) → 페이지 상단 기준 거리
      offset = Math.max(0, (size.h - scrollReq.y) * scale - el.clientHeight * 0.35)
    }
    el.scrollTo({ top: target.offsetTop + offset - 12, behavior: 'smooth' })
  }, [scrollReq, doc, scale])

  // Ctrl + 휠 확대/축소
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      const s = useStore.getState()
      s.setScale(s.scale * (e.deltaY < 0 ? 1.12 : 1 / 1.12))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <div className="pm-scroller" ref={scrollerRef} id="pm-scroller">
      <div className="pm-pages">
        {Array.from({ length: doc.numPages }, (_, i) => (
          <PageView key={`${doc.name}-${i + 1}`} pageNum={i + 1} />
        ))}
      </div>
    </div>
  )
}
