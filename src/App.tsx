import { useCallback, useEffect, useState } from 'react'
import { openFile, openPath, openViaDialog, printDoc, saveAs } from './fileOps'
import { intakeWatchedFile } from './scan/scan'
import { useStore } from './store'
import { CommentPanel } from './ui/CommentPanel'
import { MergeDialog } from './ui/MergeDialog'
import { MenuBar, fitWidth, openScanDialog } from './ui/MenuBar'
import { PdfView } from './ui/PdfView'
import { ScanDialog } from './ui/ScanDialog'
import { StatusBar } from './ui/StatusBar'
import { PropsBar, TOOLS, ToolRail } from './ui/Toolbar'
import { WatchDialog } from './ui/WatchDialog'
import { Glyph } from './ui/icons'

const KEY_TO_TOOL = new Map(TOOLS.map((t) => [t.key, t.tool]))

function isTypingTarget(el: EventTarget | null): boolean {
  const n = el as HTMLElement | null
  if (!n) return false
  const tag = n.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || n.isContentEditable
}

export default function App() {
  const doc = useStore((s) => s.doc)
  const panelOpen = useStore((s) => s.panelOpen)
  const busy = useStore((s) => s.busy)
  const dialog = useStore((s) => s.dialog)
  const [dragOver, setDragOver] = useState(false)

  // ── 시작 시 인자로 넘어온 파일 열기 ───────────────────────────────────────
  useEffect(() => {
    const b = window.papermark
    if (!b) return
    b.startupFile().then((f) => {
      if (f) openPath(f.path)
    })
    return b.onOpenPath((p) => openPath(p))
  }, [])

  // ── 스캐너 유무 확인 (스캔 버튼이 어느 창을 열지 정한다) ──────────────────
  useEffect(() => {
    const b = window.papermark
    if (!b) return
    b.scanDevices().then((res) => useStore.getState().setHasScanner(res.devices.length > 0))
  }, [])

  // ── 스캔 폴더 감시 결과 받기 (창을 닫아도 계속 동작한다) ──────────────────
  useEffect(() => {
    const b = window.papermark
    if (!b) return
    return b.onWatchEvent((e) => {
      if (e.type === 'error') {
        useStore.getState().setWatch({ on: false })
        window.alert(e.message)
        return
      }
      intakeWatchedFile(e.path, useStore.getState().watch.append ? 'append' : 'new')
    })
  }, [])

  // ── 첫 문서를 열면 너비 맞춤 ─────────────────────────────────────────────
  useEffect(() => {
    if (doc) requestAnimationFrame(fitWidth)
  }, [doc?.name])

  // ── 저장 전 이탈 경고 ─────────────────────────────────────────────────────
  useEffect(() => {
    const b = window.papermark
    if (b) {
      // Electron 에서 beforeunload 를 취소하면 대화상자 없이 창 닫기만 막혀서
      // "X 를 눌러도 안 닫히는" 상태가 된다. 저장 여부만 메인에 알리고,
      // 확인 창은 메인 프로세스가 띄운다.
      b.setDirty(useStore.getState().dirty)
      return useStore.subscribe((s, prev) => {
        if (s.dirty !== prev.dirty) b.setDirty(s.dirty)
      })
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (useStore.getState().dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  // ── 메인 프로세스가 "저장 후 닫기" 를 요청한 경우 ─────────────────────────
  useEffect(() => {
    const b = window.papermark
    if (!b) return
    return b.onSaveAndClose(async () => {
      const saved = await saveAs()
      if (saved) b.forceClose()
    })
  }, [])

  // ── 단축키 ────────────────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState()
      // 모달이 떠 있는 동안에는 문서 단축키를 받지 않는다 (Esc 는 모달이 직접 처리)
      if (s.dialog) return
      const mod = e.ctrlKey || e.metaKey

      if (mod) {
        const k = e.key.toLowerCase()
        if (k === 'o') {
          e.preventDefault()
          openViaDialog()
        } else if (k === 's') {
          e.preventDefault()
          saveAs()
        } else if (k === 'p') {
          e.preventDefault()
          printDoc()
        } else if (k === 'z') {
          e.preventDefault()
          e.shiftKey ? s.redo() : s.undo()
        } else if (k === 'y') {
          e.preventDefault()
          s.redo()
        } else if (k === '0') {
          e.preventDefault()
          s.setScale(1)
        } else if (k === '=' || k === '+') {
          e.preventDefault()
          s.setScale(s.scale * 1.15)
        } else if (k === '-') {
          e.preventDefault()
          s.setScale(s.scale / 1.15)
        }
        return
      }

      if (isTypingTarget(e.target)) return

      if (e.key === 'Escape') {
        s.select(null)
        s.setTool('select')
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && s.selected) {
        e.preventDefault()
        s.remove(s.selected)
        return
      }
      const tool = KEY_TO_TOOL.get(e.key.toUpperCase())
      if (tool && (s.doc || tool === 'select')) {
        e.preventDefault()
        s.setTool(tool)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ── 드래그 앤 드롭 ────────────────────────────────────────────────────────
  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const f = e.dataTransfer.files?.[0]
    if (f) openFile(f)
  }, [])

  return (
    <div
      className="pm-app"
      onDragOver={(e) => {
        e.preventDefault()
        if (!dragOver) setDragOver(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false)
      }}
      onDrop={onDrop}
    >
      <MenuBar />
      <PropsBar />

      <div className="pm-body">
        <ToolRail />
        <main className="pm-main">
          {doc ? (
            <PdfView />
          ) : (
            <div className="pm-empty">
              <div className="pm-empty-card">
                <Glyph name="open" />
                <h1>PDF 를 여기에 끌어다 놓으세요</h1>
                <p>또는</p>
                <div className="pm-empty-actions">
                  <button type="button" className="pm-btn pm-btn-primary pm-btn-lg" onClick={openViaDialog}>
                    PDF 파일 선택
                  </button>
                  <button type="button" className="pm-btn pm-btn-lg" onClick={openScanDialog}>
                    스캔해서 열기
                  </button>
                </div>
                <ul className="pm-empty-tips">
                  <li>
                    <b>취소선</b> — 잘못된 글자 위를 드래그하면 그 줄에 자동으로 빨간 선이 그어집니다
                  </li>
                  <li>
                    <b>번호 ①②③</b> — 수정 요청 지점에 번호를 찍고 오른쪽 목록에 의견을 적으세요
                  </li>
                  <li>
                    <b>저장</b> — 원본은 그대로 두고 <code>파일명_review.pdf</code> 로 새로 저장됩니다
                  </li>
                </ul>
              </div>
            </div>
          )}
        </main>
        {panelOpen && <CommentPanel />}
      </div>

      <StatusBar />

      {dragOver && (
        <div className="pm-dropzone">
          <div>PDF 를 놓으면 열립니다</div>
        </div>
      )}
      {busy && (
        <div className="pm-busy">
          <div className="pm-busy-box">{busy}</div>
        </div>
      )}

      {dialog === 'scan' && <ScanDialog />}
      {dialog === 'watch' && <WatchDialog />}
      {dialog === 'merge' && <MergeDialog />}
    </div>
  )
}
