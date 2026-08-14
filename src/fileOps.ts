import { MergeError, appendedName, mergeBytes } from './export/mergePdf'
import { buildAnnotatedPdf, reviewFileName } from './export/savePdf'
import { PdfOpenError, openPdf } from './pdf/pdfjs'
import { useStore } from './store'

const bridge = () => window.papermark

function dirOf(p: string): string {
  const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'))
  return i < 0 ? '' : p.slice(0, i + 1)
}

async function guard<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (e: any) {
    const known = e instanceof PdfOpenError || e instanceof MergeError
    const msg = known ? e.message : `작업에 실패했습니다.\n${e?.message ?? e}`
    window.alert(msg)
    useStore.getState().setBusy(null)
    return null
  }
}

/** 저장하지 않은 변경이 있으면 확인 */
async function confirmDiscard(): Promise<boolean> {
  const s = useStore.getState()
  if (!s.dirty) return true
  const msg = '저장하지 않은 주석이 있습니다. 그래도 진행할까요?'
  if (bridge()) return bridge()!.confirmClose(msg)
  return window.confirm(msg)
}

export async function openViaDialog(): Promise<void> {
  if (!(await confirmDiscard())) return
  const b = bridge()
  if (b) {
    const f = await b.openDialog()
    if (!f) return
    await guard(() => openPdf(f.data, f.name, f.path))
    return
  }
  // 브라우저 모드
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'application/pdf,.pdf'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (file) await openFile(file, true)
  }
  input.click()
}

export async function openFile(file: File, skipConfirm = false): Promise<void> {
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
    window.alert('PDF 파일만 열 수 있습니다.')
    return
  }
  if (!skipConfirm && !(await confirmDiscard())) return
  const buf = new Uint8Array(await file.arrayBuffer())
  const path = bridge()?.pathForFile(file) ?? undefined
  await guard(() => openPdf(buf, file.name, path))
}

/** 이미 메모리에 있는 바이트를 새 문서로 연다 (스캔 결과·병합 결과용) */
export async function openBytes(bytes: Uint8Array, name: string): Promise<void> {
  if (!(await confirmDiscard())) return
  await guard(() => openPdf(bytes, name))
}

/**
 * 현재 문서 **뒤에** 붙인다. 열린 문서가 없으면 그냥 연다.
 * 페이지가 뒤에만 늘어나므로 기존 주석은 그대로 유지된다.
 */
export async function appendBytes(bytes: Uint8Array, name: string): Promise<void> {
  const s = useStore.getState()
  if (!s.doc) {
    await guard(() => openPdf(bytes, name))
    return
  }
  s.setBusy('붙이는 중…')
  await guard(async () => {
    const merged = await mergeBytes([s.doc!.bytes, bytes])
    // path 는 원본 파일 것을 유지한다 — 저장할 때 같은 폴더가 기본값이 되도록.
    await openPdf(merged, appendedName(s.doc!.name), s.doc!.path, { keepAnnots: true })
    return true
  })
  useStore.getState().setBusy(null)
}

/** 파일 선택 → 현재 문서 뒤에 붙이기 */
export async function appendViaDialog(): Promise<void> {
  const b = bridge()
  if (b) {
    const f = await b.openDialog()
    if (f) await appendBytes(f.data, f.name)
    return
  }
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'application/pdf,.pdf'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (file) await appendBytes(new Uint8Array(await file.arrayBuffer()), file.name)
  }
  input.click()
}

export async function openPath(p: string): Promise<void> {
  const b = bridge()
  if (!b) return
  if (!(await confirmDiscard())) return
  const f = await b.readFile(p)
  if (f) await guard(() => openPdf(f.data, f.name, f.path))
}

/** 주석을 얹은 새 파일로 저장 (원본 유지). 실제로 저장됐으면 true. */
export async function saveAs(): Promise<boolean> {
  const s = useStore.getState()
  if (!s.doc) return false
  s.setBusy('저장하는 중…')
  const out = await guard(async () => {
    const bytes = await buildAnnotatedPdf(s.doc!.bytes, s.annots)
    const fileName = reviewFileName(s.doc!.name)
    const b = bridge()
    if (b) {
      const defaultPath = (s.doc!.path ? dirOf(s.doc!.path) : '') + fileName
      const saved = await b.saveDialog(defaultPath, bytes)
      return saved
    }
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    return fileName
  })
  useStore.getState().setBusy(null)
  if (!out) return false
  useStore.getState().markSaved()
  return true
}

/** 주석이 포함된 상태로 인쇄 */
export async function printDoc(): Promise<void> {
  const s = useStore.getState()
  if (!s.doc) return
  s.setBusy('인쇄 준비 중…')
  await guard(async () => {
    const bytes = await buildAnnotatedPdf(s.doc!.bytes, s.annots)
    const b = bridge()
    if (b) {
      await b.printPdf(bytes)
      return true
    }
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
    const w = window.open(url, '_blank')
    if (!w) window.alert('팝업이 차단되었습니다. 팝업을 허용한 뒤 다시 시도하세요.')
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    return true
  })
  useStore.getState().setBusy(null)
}

export async function closeDoc(): Promise<void> {
  if (!(await confirmDiscard())) return
  const d = useStore.getState().doc
  if (d?.pdf) {
    try {
      d.pdf.destroy()
    } catch {
      /* noop */
    }
  }
  useStore.getState().setDoc(null)
}
