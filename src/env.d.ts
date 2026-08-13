/// <reference types="vite/client" />

interface PaperMarkFile {
  path: string
  name: string
  data: Uint8Array
}

interface PaperMarkBridge {
  isElectron: true
  startupFile(): Promise<PaperMarkFile | null>
  readFile(filePath: string): Promise<PaperMarkFile | null>
  openDialog(): Promise<PaperMarkFile | null>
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
}

interface Window {
  papermark?: PaperMarkBridge
}

declare module '*?url' {
  const src: string
  export default src
}
