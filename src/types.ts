/**
 * 좌표계 규칙
 * ------------------------------------------------------------------
 * 모든 주석 좌표는 **PDF 사용자 공간(user space, pt 단위, 원점 좌하단, y 위쪽 증가)** 에 저장한다.
 * - 화면 표시: pdf.js viewport.convertToViewportPoint()
 * - 화면 → 저장: pdf.js viewport.convertToPdfPoint()
 * - 저장(export): pdf-lib 이 동일한 user space 를 쓰므로 변환 없이 그대로 사용
 * 덕분에 확대/축소·페이지 회전이 바뀌어도 주석 데이터는 그대로 유지된다.
 *
 * 점 앵커형 주석(text/note/stamp/number/check)의 (x, y) 는 "화면 기준 좌측 상단" 모서리다.
 */

export type Tool =
  | 'select'
  | 'strike'
  | 'highlight'
  | 'pen'
  | 'text'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'cover'
  | 'number'
  | 'check'
  | 'note'
  | 'stamp'

/** x,y = 좌하단, w/h 는 항상 양수 */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export type Pt = [number, number]

interface Base {
  id: string
  page: number
  color: string
  /** 댓글 패널에 남기는 코멘트 (text/note 는 본문을 그대로 쓰므로 미사용) */
  note?: string
}

export interface StrikeAnnot extends Base {
  kind: 'strike'
  width: number
  /** [x1,y1,x2,y2] — 텍스트 줄마다 한 개 */
  lines: [number, number, number, number][]
}

export interface HighlightAnnot extends Base {
  kind: 'highlight'
  rects: Rect[]
}

export interface PenAnnot extends Base {
  kind: 'pen'
  width: number
  points: Pt[]
}

export interface TextAnnot extends Base {
  kind: 'text'
  x: number
  y: number
  text: string
  size: number
}

export interface RectAnnot extends Base {
  kind: 'rect'
  rect: Rect
  width: number
}

export interface EllipseAnnot extends Base {
  kind: 'ellipse'
  rect: Rect
  width: number
}

export interface ArrowAnnot extends Base {
  kind: 'arrow'
  from: Pt
  to: Pt
  width: number
}

/** 영역 가리기 — 흰색으로 덮고 테두리 표시 (원본은 그대로, 새 파일에만 반영) */
export interface CoverAnnot extends Base {
  kind: 'cover'
  rect: Rect
  width: number
}

export interface NumberAnnot extends Base {
  kind: 'number'
  x: number
  y: number
  n: number
  size: number
}

export interface CheckAnnot extends Base {
  kind: 'check'
  x: number
  y: number
  size: number
  checked: boolean
}

export interface NoteAnnot extends Base {
  kind: 'note'
  x: number
  y: number
  text: string
  size: number
}

export interface StampAnnot extends Base {
  kind: 'stamp'
  x: number
  y: number
  label: string
  size: number
  /** 도장 아래 날짜 표시 여부 */
  withDate: boolean
  /** YYYY-MM-DD */
  date: string
}

export type Annotation =
  | StrikeAnnot
  | HighlightAnnot
  | PenAnnot
  | TextAnnot
  | RectAnnot
  | EllipseAnnot
  | ArrowAnnot
  | CoverAnnot
  | NumberAnnot
  | CheckAnnot
  | NoteAnnot
  | StampAnnot

export type AnnotKind = Annotation['kind']

export const KIND_LABEL: Record<AnnotKind, string> = {
  strike: '취소선',
  highlight: '형광펜',
  pen: '자유펜',
  text: '텍스트',
  rect: '사각형',
  ellipse: '원',
  arrow: '화살표',
  cover: '가리기',
  number: '번호',
  check: '체크',
  note: '메모',
  stamp: '스탬프',
}

/** 점 앵커형(좌상단 기준) 주석인지 */
export function isAnchored(
  a: Annotation
): a is TextAnnot | NoteAnnot | StampAnnot | NumberAnnot | CheckAnnot {
  return (
    a.kind === 'text' || a.kind === 'note' || a.kind === 'stamp' || a.kind === 'number' || a.kind === 'check'
  )
}

/** rect 하나로 이루어진 주석인지 (리사이즈 핸들 대상) */
export function isRectShape(a: Annotation): a is RectAnnot | EllipseAnnot | CoverAnnot {
  return a.kind === 'rect' || a.kind === 'ellipse' || a.kind === 'cover'
}
