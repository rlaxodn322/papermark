import { appendBytes, openBytes } from '../fileOps'
import { useStore } from '../store'
import { ImageError, imagesToPdf, isPdf } from './imagesToPdf'

const bridge = () => window.papermark

/** "스캔_20260814_1432.pdf" */
export function scanFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `스캔_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(
    now.getMinutes()
  )}.pdf`
}

export const DEFAULT_SCAN: ScanOptions = {
  deviceId: '',
  dpi: 200,
  mode: 'gray',
  source: 'adf',
}

/** 스캔 결과를 어떻게 처리할지 */
export type Landing = 'new' | 'append'

async function land(bytes: Uint8Array, name: string, to: Landing): Promise<void> {
  if (to === 'append' && useStore.getState().doc) await appendBytes(bytes, name)
  else await openBytes(bytes, name)
}

/**
 * A. 스캐너에서 직접 받아 온다.
 * 실패하면 사유를 문자열로 돌려준다 (스캔 창이 "폴더에서 받기로 전환" 안내를 띄운다).
 */
export async function scanToDoc(opts: ScanOptions, to: Landing): Promise<string | null> {
  const b = bridge()
  if (!b) return '이 기능은 설치본(Electron)에서만 동작합니다.'

  const s = useStore.getState()
  s.setBusy('스캐너 준비 중…')
  const off = b.onScanProgress((n) => useStore.getState().setBusy(`${n}장째 스캔 중…`))

  let res: ScanResult
  try {
    res = await b.scanRun(opts)
  } catch (e: any) {
    off()
    useStore.getState().setBusy(null)
    return `스캔을 실행하지 못했습니다.\n${e?.message ?? e}`
  }
  off()

  if (!res.ok || !res.files.length) {
    useStore.getState().setBusy(null)
    return res.error ?? '스캔된 페이지가 없습니다.'
  }

  try {
    useStore.getState().setBusy('PDF 만드는 중…')
    const images: Uint8Array[] = []
    for (const p of res.files) {
      const f = await b.readFile(p)
      if (f) images.push(f.data)
    }
    if (!images.length) return '스캔 이미지를 읽지 못했습니다.'

    const bytes = await imagesToPdf(images, {
      dpi: opts.dpi,
      onPage: (done, total) => useStore.getState().setBusy(`PDF 만드는 중… (${done}/${total})`),
    })
    useStore.getState().setBusy(null)
    await land(bytes, scanFileName(), to)
    return null
  } catch (e: any) {
    return e instanceof ImageError ? e.message : `PDF 를 만들지 못했습니다.\n${e?.message ?? e}`
  } finally {
    useStore.getState().setBusy(null)
    b.scanCleanup(res.dir ?? '')
  }
}

/**
 * 감시 폴더 파일을 한 건씩 순서대로 처리한다.
 * 스캔 한 번에 파일이 여러 개 떨어질 수 있는데, 동시에 열면 서로 문서를 덮어쓴다.
 */
let intakeQueue: Promise<void> = Promise.resolve()

/**
 * B. 감시 폴더에 새로 들어온 파일을 문서로 받는다.
 * PDF 면 그대로, 이미지면 PDF 로 감싼다.
 */
export function intakeWatchedFile(filePath: string, to: Landing): Promise<void> {
  intakeQueue = intakeQueue.then(() => intakeOne(filePath, to)).catch(() => {})
  return intakeQueue
}

async function intakeOne(filePath: string, to: Landing): Promise<void> {
  const b = bridge()
  if (!b) return

  const f = await b.readFile(filePath)
  if (!f) {
    window.alert(`스캔 파일을 읽지 못했습니다.\n${filePath}`)
    return
  }

  useStore.getState().setWatch({ last: f.name })

  try {
    if (isPdf(f.data)) {
      await land(f.data, f.name, to)
      return
    }
    // 이미지 한 장 — 감시 폴더로 들어오는 이미지는 대개 200~300dpi 다.
    const bytes = await imagesToPdf([f.data], { dpi: 200 })
    await land(bytes, f.name.replace(/\.[^.]+$/, '.pdf'), to)
  } catch (e: any) {
    window.alert(e instanceof ImageError ? e.message : `파일을 열지 못했습니다.\n${e?.message ?? e}`)
  }
}

/** 감시 시작 — 성공하면 스토어에 상태를 남긴다. 실패 사유는 문자열로 돌려준다. */
export async function startWatching(dir: string, append: boolean): Promise<string | null> {
  const b = bridge()
  if (!b) return '이 기능은 설치본(Electron)에서만 동작합니다.'
  const res = await b.watchStart(dir)
  if (!res.ok) {
    useStore.getState().setWatch({ on: false })
    return res.error ?? '폴더를 감시하지 못했습니다.'
  }
  useStore.getState().setWatch({ dir, on: true, append })
  b.setSettings({ scanFolder: dir })
  return null
}

export async function stopWatching(): Promise<void> {
  await bridge()?.watchStop()
  useStore.getState().setWatch({ on: false })
}
