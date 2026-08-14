import { useEffect, useRef, useState } from 'react'
import { appendViaDialog, closeDoc, openViaDialog, printDoc, saveAs } from '../fileOps'
import { useStore } from '../store'
import { Glyph } from './icons'

/**
 * 스캔 창 열기.
 * 스캐너가 등록돼 있으면 직접 스캔, 없으면 폴더 감시로 보낸다 — 사용자가 어느 쪽인지
 * 알 필요 없게 한다. (아직 확인 전이면 스캔 창이 직접 상황을 안내한다)
 */
export function openScanDialog() {
  const s = useStore.getState()
  s.setDialog(s.hasScanner === false ? 'watch' : 'scan')
}

export function fitWidth() {
  const s = useStore.getState()
  if (!s.doc) return
  const el = document.getElementById('pm-scroller')
  if (!el) return
  const pw = s.doc.sizes[Math.min(s.page, s.doc.numPages) - 1]?.w ?? 595
  s.setScale((el.clientWidth - 64) / pw)
}

export function fitPage() {
  const s = useStore.getState()
  if (!s.doc) return
  const el = document.getElementById('pm-scroller')
  if (!el) return
  const size = s.doc.sizes[Math.min(s.page, s.doc.numPages) - 1]
  if (!size) return
  s.setScale(Math.min((el.clientWidth - 64) / size.w, (el.clientHeight - 56) / size.h))
}

interface MenuItem {
  label: string
  hint?: string
  run: () => void
  disabled?: boolean
  sep?: boolean
}

function Menu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div className="pm-menu" ref={ref}>
      <button type="button" className={`pm-menu-label${open ? ' is-open' : ''}`} onClick={() => setOpen((v) => !v)}>
        {label}
      </button>
      {open && (
        <div className="pm-menu-pop" role="menu">
          {items.map((it, i) => (
            <div key={i}>
              {it.sep && <div className="pm-menu-sep" />}
              <button
                type="button"
                className="pm-menu-item"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false)
                  it.run()
                }}
              >
                <span>{it.label}</span>
                {it.hint && <kbd>{it.hint}</kbd>}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** 왼쪽은 바로 실행, 오른쪽 ▾ 는 관련 동작 목록을 연다 */
function SplitButton({
  label,
  icon,
  primary,
  onClick,
  items,
}: {
  label: string
  icon: 'open' | 'scan'
  primary?: boolean
  onClick: () => void
  items: MenuItem[]
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div className="pm-split" ref={ref}>
      <button type="button" className={`pm-btn${primary ? ' pm-btn-primary' : ''}`} onClick={onClick}>
        <Glyph name={icon} /> {label}
      </button>
      <button
        type="button"
        className={`pm-btn pm-split-caret${primary ? ' pm-btn-primary' : ''}${open ? ' is-open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title={`${label} 관련 기능`}
      >
        ▾
      </button>
      {open && (
        <div className="pm-menu-pop pm-split-pop" role="menu">
          {items.map((it, i) => (
            <div key={i}>
              {it.sep && <div className="pm-menu-sep" />}
              <button
                type="button"
                className="pm-menu-item"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false)
                  it.run()
                }}
              >
                <span>{it.label}</span>
                {it.hint && <kbd>{it.hint}</kbd>}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function MenuBar() {
  const doc = useStore((s) => s.doc)
  const dirty = useStore((s) => s.dirty)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const page = useStore((s) => s.page)
  const clearPage = useStore((s) => s.clearPage)
  const panelOpen = useStore((s) => s.panelOpen)
  const setPanelOpen = useStore((s) => s.setPanelOpen)
  const setScale = useStore((s) => s.setScale)
  const scale = useStore((s) => s.scale)
  const setDialog = useStore((s) => s.setDialog)
  const watching = useStore((s) => s.watch.on)

  const scanItems: MenuItem[] = [
    { label: '스캐너로 스캔…', run: () => setDialog('scan') },
    { label: '스캔 폴더에서 받기…', run: () => setDialog('watch') },
  ]
  const openItems: MenuItem[] = [
    { label: 'PDF 열기…', hint: 'Ctrl+O', run: openViaDialog },
    { label: 'PDF 뒤에 붙이기…', run: appendViaDialog, disabled: !doc, sep: true },
    { label: '여러 PDF 합치기…', run: () => setDialog('merge') },
  ]

  return (
    <header className="pm-menubar">
      <div className="pm-brand">PaperMark</div>

      <Menu
        label="파일"
        items={[
          { label: 'PDF 열기…', hint: 'Ctrl+O', run: openViaDialog },
          { label: 'PDF 뒤에 붙이기…', run: appendViaDialog, disabled: !doc },
          { label: '여러 PDF 합치기…', run: () => setDialog('merge') },
          { label: '스캐너로 스캔…', run: () => setDialog('scan'), sep: true },
          { label: '스캔 폴더에서 받기…', run: () => setDialog('watch') },
          { label: '새 파일로 저장…', hint: 'Ctrl+S', run: saveAs, disabled: !doc, sep: true },
          { label: '인쇄…', hint: 'Ctrl+P', run: printDoc, disabled: !doc },
          { label: '닫기', run: closeDoc, disabled: !doc, sep: true },
          ...(window.papermark ? [{ label: '끝내기', run: () => window.papermark!.quit() }] : []),
        ]}
      />
      <Menu
        label="편집"
        items={[
          { label: '실행취소', hint: 'Ctrl+Z', run: undo, disabled: !canUndo },
          { label: '다시실행', hint: 'Ctrl+Y', run: redo, disabled: !canRedo },
          { label: `${page}페이지 주석 모두 지우기`, run: () => clearPage(page), disabled: !doc, sep: true },
        ]}
      />
      <Menu
        label="보기"
        items={[
          { label: '확대', hint: 'Ctrl + +', run: () => setScale(scale * 1.15), disabled: !doc },
          { label: '축소', hint: 'Ctrl + -', run: () => setScale(scale / 1.15), disabled: !doc },
          { label: '실제 크기 (100%)', hint: 'Ctrl+0', run: () => setScale(1), disabled: !doc, sep: true },
          { label: '너비 맞춤', run: fitWidth, disabled: !doc },
          { label: '페이지 맞춤', run: fitPage, disabled: !doc },
          { label: panelOpen ? '주석 목록 숨기기' : '주석 목록 보기', run: () => setPanelOpen(!panelOpen), sep: true },
        ]}
      />

      <div className="pm-menubar-actions">
        <SplitButton label="열기" icon="open" primary onClick={openViaDialog} items={openItems} />
        <SplitButton label="스캔" icon="scan" onClick={openScanDialog} items={scanItems} />
        {watching && (
          <span className="pm-live" title="스캔 폴더를 감시하고 있습니다">
            <i /> 스캔 대기
          </span>
        )}
        <button type="button" className="pm-btn" onClick={saveAs} disabled={!doc}>
          <Glyph name="save" /> 저장
        </button>
        <button type="button" className="pm-btn" onClick={printDoc} disabled={!doc}>
          <Glyph name="print" /> 인쇄
        </button>
        <span className="pm-sep" />
        <button type="button" className="pm-icon-btn" onClick={undo} disabled={!canUndo} title="실행취소 (Ctrl+Z)">
          <Glyph name="undo" />
        </button>
        <button type="button" className="pm-icon-btn" onClick={redo} disabled={!canRedo} title="다시실행 (Ctrl+Y)">
          <Glyph name="redo" />
        </button>
      </div>

      <div className="pm-menubar-file">
        {doc ? (
          <>
            <span className="pm-file-name" title={doc.path ?? doc.name}>
              {doc.name}
            </span>
            {dirty && <span className="pm-dot" title="저장하지 않은 변경 있음" />}
          </>
        ) : (
          <span className="pm-file-name pm-muted">열린 문서 없음</span>
        )}
        <button
          type="button"
          className={`pm-icon-btn${panelOpen ? ' is-active' : ''}`}
          onClick={() => setPanelOpen(!panelOpen)}
          title="주석 목록"
        >
          <Glyph name="panel" />
        </button>
      </div>
    </header>
  )
}
