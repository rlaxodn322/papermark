import { useEffect, useState } from 'react'
import { MergeError, countPages, mergePdfs, parseRange } from '../export/mergePdf'
import { openBytes } from '../fileOps'
import { useStore } from '../store'
import { Modal } from './Modal'

interface Item {
  key: string
  name: string
  bytes: Uint8Array
  pages: number
  /** "1-3,5" — 비우면 전체 */
  range: string
  /** 현재 열려 있는 문서에서 가져온 항목 */
  current?: boolean
}

let seq = 0

export function MergeDialog() {
  const setDialog = useStore((s) => s.setDialog)
  const doc = useStore((s) => s.doc)
  const [items, setItems] = useState<Item[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // 열려 있는 문서를 첫 항목으로 넣어 둔다 — 대개 여기에 뭔가를 더 붙이려는 상황이다
  useEffect(() => {
    if (!doc) return
    setItems([
      { key: `cur-${seq++}`, name: doc.name, bytes: doc.bytes, pages: doc.numPages, range: '', current: true },
    ])
  }, [])

  const addFiles = async () => {
    setError(null)
    const b = window.papermark
    const picked: { name: string; bytes: Uint8Array }[] = []

    if (b) {
      for (const f of await b.openManyDialog()) picked.push({ name: f.name, bytes: f.data })
    } else {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'application/pdf,.pdf'
      input.multiple = true
      const files: File[] = await new Promise((res) => {
        input.onchange = () => res(Array.from(input.files ?? []))
        input.click()
      })
      for (const f of files) picked.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })
    }

    const next: Item[] = []
    for (const p of picked) {
      try {
        next.push({ key: `f-${seq++}`, name: p.name, bytes: p.bytes, pages: await countPages(p.bytes, p.name), range: '' })
      } catch (e: any) {
        setError(e instanceof MergeError ? e.message : `"${p.name}" 을 읽지 못했습니다.`)
      }
    }
    if (next.length) setItems((prev) => [...prev, ...next])
  }

  const move = (i: number, d: -1 | 1) => {
    setItems((prev) => {
      const j = i + d
      if (j < 0 || j >= prev.length) return prev
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  const remove = (i: number) => setItems((prev) => prev.filter((_, k) => k !== i))

  const setRange = (i: number, range: string) =>
    setItems((prev) => prev.map((it, k) => (k === i ? { ...it, range } : it)))

  /** 실제로 합쳐질 페이지 수 */
  const total = items.reduce((n, it) => {
    const sel = parseRange(it.range, it.pages)
    return n + (sel === null ? it.pages : sel.length)
  }, 0)

  const run = async () => {
    if (items.length < 2) {
      setError('합칠 PDF 를 2개 이상 선택하세요.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      const bytes = await mergePdfs(
        items.map((it) => ({ bytes: it.bytes, indices: parseRange(it.range, it.pages) ?? undefined, name: it.name }))
      )
      const base = items[0].name.replace(/\.pdf$/i, '')
      setDialog(null)
      await openBytes(bytes, `${base}_외${items.length - 1}건.pdf`)
    } catch (e: any) {
      setError(e instanceof MergeError ? e.message : `합치지 못했습니다.\n${e?.message ?? e}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="여러 PDF 합치기"
      wide
      onClose={() => !busy && setDialog(null)}
      footer={
        <>
          <button type="button" className="pm-btn" onClick={addFiles} disabled={busy}>
            + PDF 추가
          </button>
          <span className="pm-spacer" />
          <span className="pm-muted">
            {items.length}개 · 합계 {total}페이지
          </span>
          <button type="button" className="pm-btn" onClick={() => setDialog(null)} disabled={busy}>
            취소
          </button>
          <button type="button" className="pm-btn pm-btn-primary" onClick={run} disabled={busy || items.length < 2}>
            {busy ? '합치는 중…' : '합쳐서 열기'}
          </button>
        </>
      }
    >
      {items.length === 0 ? (
        <p className="pm-modal-note">
          <b>+ PDF 추가</b> 로 합칠 파일을 고르세요. 목록 순서대로 이어 붙습니다.
        </p>
      ) : (
        <ul className="pm-merge-list">
          {items.map((it, i) => (
            <li key={it.key}>
              <span className="pm-merge-no">{i + 1}</span>
              <span className="pm-merge-name" title={it.name}>
                {it.name}
                {it.current && <em> (현재 문서)</em>}
                <small>{it.pages}페이지</small>
              </span>
              <input
                className="pm-merge-range"
                value={it.range}
                placeholder="전체"
                title="합칠 페이지 — 예: 1-3,5 (비우면 전체)"
                onChange={(e) => setRange(i, e.target.value)}
              />
              <button type="button" className="pm-icon-btn" onClick={() => move(i, -1)} disabled={i === 0} title="위로">
                ↑
              </button>
              <button
                type="button"
                className="pm-icon-btn"
                onClick={() => move(i, 1)}
                disabled={i === items.length - 1}
                title="아래로"
              >
                ↓
              </button>
              <button type="button" className="pm-icon-btn" onClick={() => remove(i)} title="목록에서 빼기">
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="pm-modal-note">
        합친 결과는 <b>새 문서</b>로 열립니다. 지금 문서에 달아 둔 주석은 사라지니 필요하면 먼저 저장하세요.
        책갈피·입력폼·하이퍼링크는 합치는 과정에서 사라집니다.
      </p>

      {error && <div className="pm-modal-error">{error}</div>}
    </Modal>
  )
}
