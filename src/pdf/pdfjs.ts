import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { useStore, type DocState, type PageSize } from '../store'
import { resetTextCache } from './textLayer'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

/** vite base:'./' 이므로 index.html 기준 상대 경로로 해석한다 (file:// 에서도 동작) */
const CMAP_URL = new URL('pdfjs/cmaps/', document.baseURI).toString()
const STD_FONT_URL = new URL('pdfjs/standard_fonts/', document.baseURI).toString()

export { pdfjsLib }

export class PdfOpenError extends Error {}

export interface OpenOpts {
  /**
   * 주석·실행취소 기록을 유지한다. 기존 페이지 **뒤에** 페이지를 붙인 경우에만 안전하다
   * (1~N 페이지 번호가 그대로이므로 주석을 다시 매길 필요가 없다).
   */
  keepAnnots?: boolean
}

/**
 * PDF 를 열어 스토어에 적재한다.
 * bytes 는 원본 그대로 보관하고, pdf.js 에는 복사본을 넘긴다.
 * (pdf.js 가 ArrayBuffer 를 워커로 transfer 하면서 detach 시키기 때문)
 */
export async function openPdf(
  bytes: Uint8Array,
  name: string,
  filePath?: string,
  opts: OpenOpts = {}
): Promise<void> {
  const store = useStore.getState()
  store.setBusy('PDF 여는 중…')
  try {
    const task = pdfjsLib.getDocument({
      data: bytes.slice(0),
      cMapUrl: CMAP_URL,
      cMapPacked: true,
      standardFontDataUrl: STD_FONT_URL,
      // 폐쇄망 환경: 외부 리소스 요청을 하지 않도록
      isEvalSupported: false,
      disableAutoFetch: false,
    })
    const pdf = await task.promise

    const sizes: PageSize[] = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const p = await pdf.getPage(i)
      const v = p.getViewport({ scale: 1 })
      sizes.push({ w: v.width, h: v.height })
    }

    // 이전 문서 정리
    const old = useStore.getState().doc
    if (old?.pdf) {
      try {
        old.pdf.destroy()
      } catch {
        /* noop */
      }
    }
    resetTextCache()

    const doc: DocState = { name, path: filePath, bytes, pdf, numPages: pdf.numPages, sizes }
    useStore.getState().setDoc(doc, opts.keepAnnots)
  } catch (e: any) {
    const msg =
      e?.name === 'PasswordException'
        ? '암호가 걸린 PDF 는 열 수 없습니다.'
        : `PDF 를 열지 못했습니다.\n${e?.message ?? e}`
    throw new PdfOpenError(msg)
  } finally {
    useStore.getState().setBusy(null)
  }
}
