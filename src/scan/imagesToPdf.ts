import { PDFDocument } from 'pdf-lib'

/**
 * 스캔 이미지 → PDF.
 *
 * 스캐너/복합기가 뱉는 형식이 제각각(JPEG·PNG·BMP)이라 캔버스로 한 번 통과시켜
 * JPEG 로 통일한다. 덕분에 용량도 여기서 한 번에 조절된다.
 */

export class ImageError extends Error {}

/** 확장자를 믿지 않고 앞부분 바이트로 판별한다 */
function sniffMime(b: Uint8Array): string | null {
  if (b.length < 4) return null
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg'
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp'
  if ((b[0] === 0x49 && b[1] === 0x49) || (b[0] === 0x4d && b[1] === 0x4d)) return 'image/tiff'
  return null
}

/** PDF 파일인지 (감시 폴더에서 온 파일 구분용) */
export function isPdf(b: Uint8Array): boolean {
  return b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 // %PDF
}

async function toJpeg(raw: Uint8Array, quality: number): Promise<{ data: Uint8Array; w: number; h: number }> {
  const mime = sniffMime(raw)
  if (mime === 'image/tiff') {
    throw new ImageError(
      'TIFF 이미지는 열 수 없습니다.\n복합기 스캔 설정에서 PDF 또는 JPEG 로 바꿔 주세요.'
    )
  }
  if (!mime) throw new ImageError('알 수 없는 이미지 형식입니다.')

  const copy = new Uint8Array(raw) // Blob 이 원본 버퍼를 물지 않도록 복사
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(new Blob([copy], { type: mime }))
  } catch (e: any) {
    throw new ImageError(`이미지를 읽지 못했습니다.\n${e?.message ?? e}`)
  }

  const canvas = document.createElement('canvas')
  canvas.width = bmp.width
  canvas.height = bmp.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new ImageError('이미지를 변환할 수 없습니다.')
  // JPEG 는 투명도가 없다. 투명 PNG 가 검게 나오지 않도록 흰 바탕을 깔아 둔다.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bmp, 0, 0)
  bmp.close()

  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality))
  if (!blob) throw new ImageError('이미지를 변환하지 못했습니다.')
  return { data: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height }
}

export interface ImagesToPdfOpts {
  /** 스캔 해상도 — 픽셀 크기를 실제 종이 크기(pt)로 되돌리는 데 쓴다 */
  dpi: number
  quality?: number
  onPage?: (done: number, total: number) => void
}

/** 이미지 여러 장을 한 장씩 페이지로 담은 PDF 바이트를 만든다. */
export async function imagesToPdf(images: Uint8Array[], opts: ImagesToPdfOpts): Promise<Uint8Array> {
  if (!images.length) throw new ImageError('변환할 이미지가 없습니다.')
  const dpi = opts.dpi > 0 ? opts.dpi : 200
  const quality = opts.quality ?? 0.82

  const pdf = await PDFDocument.create()
  for (let i = 0; i < images.length; i++) {
    const { data, w, h } = await toJpeg(images[i], quality)
    const img = await pdf.embedJpg(data)
    // 픽셀 → pt (1pt = 1/72inch)
    const pw = (w / dpi) * 72
    const ph = (h / dpi) * 72
    const page = pdf.addPage([pw, ph])
    page.drawImage(img, { x: 0, y: 0, width: pw, height: ph })
    opts.onPage?.(i + 1, images.length)
  }
  return pdf.save({ useObjectStreams: false })
}
