/// <reference types="vite/client" />

interface PaperMarkFile {
  path: string
  name: string
  data: Uint8Array
}

interface ScanDevice {
  id: string
  name: string
}

interface ScanOptions {
  deviceId: string
  /** 75~600 */
  dpi: number
  mode: 'color' | 'gray' | 'bw'
  /** adf = 자동급지, duplex = 자동급지 양면, flatbed = 평판 1장 */
  source: 'adf' | 'duplex' | 'flatbed'
  maxPages?: number
}

interface ScanResult {
  ok: boolean
  /** 스캔 결과 이미지가 담긴 임시 폴더 — 다 읽고 나면 scanCleanup 으로 지운다 */
  dir: string | null
  files: string[]
  error: string | null
}

/** 감시 폴더에서 온 알림 */
type WatchEvent = { type: 'file'; path: string; name: string } | { type: 'error'; message: string }

interface PaperMarkSettings {
  scanFolder?: string
  scanDeviceId?: string
  scanDpi?: number
  scanMode?: 'color' | 'gray' | 'bw'
  scanSource?: 'adf' | 'duplex' | 'flatbed'
}

interface PaperMarkBridge {
  isElectron: true
  startupFile(): Promise<PaperMarkFile | null>
  readFile(filePath: string): Promise<PaperMarkFile | null>
  openDialog(): Promise<PaperMarkFile | null>
  openManyDialog(): Promise<PaperMarkFile[]>
  saveDialog(defaultPath: string, data: Uint8Array): Promise<string | null>
  showInFolder(filePath: string): Promise<void>
  printPdf(data: Uint8Array): Promise<boolean>
  confirmClose(message: string): Promise<boolean>
  quit(): void
  pathForFile(file: File): string | null
  onOpenPath(cb: (p: string) => void): () => void
  /** 저장하지 않은 변경 여부를 메인 프로세스에 알린다 (창 닫기 확인용) */
  setDirty(v: boolean): void
  /** 메인이 "저장 후 닫기" 를 선택했을 때 호출된다 */
  onSaveAndClose(cb: () => void): () => void
  /** 확인 절차를 건너뛰고 창을 닫는다 */
  forceClose(): void

  // ── 스캔 ────────────────────────────────────────────────────────────────
  /** 이 PC 에 등록된 스캐너 목록 (WIA) */
  scanDevices(): Promise<{ ok: boolean; devices: ScanDevice[]; error?: string }>
  scanRun(opts: ScanOptions): Promise<ScanResult>
  scanCleanup(dir: string): Promise<void>
  /** 몇 장째 스캔했는지 알려 준다 */
  onScanProgress(cb: (pages: number) => void): () => void

  pickFolder(): Promise<string | null>
  watchStart(dir: string): Promise<{ ok: boolean; error: string | null }>
  watchStop(): Promise<void>
  onWatchEvent(cb: (e: WatchEvent) => void): () => void

  getSettings(): Promise<PaperMarkSettings>
  setSettings(patch: PaperMarkSettings): Promise<PaperMarkSettings>
}

interface Window {
  papermark?: PaperMarkBridge
}

declare module '*?url' {
  const src: string
  export default src
}
