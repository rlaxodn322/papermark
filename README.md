# PaperMark

사내 페이퍼리스 업무용 **가벼운 PDF 검토/주석 프로그램**.
PDF 내용을 고치는 프로그램이 아니라, **검토하고 표시를 남기는** 프로그램입니다.

- Windows 10 / 11, 설치 불필요 — 폴더째 복사해서 실행
- 인터넷 연결 불필요 — 외부 통신을 코드 수준에서 차단해 폐쇄망에서 그대로 동작
- **원본 PDF 는 절대 수정하지 않습니다.** 항상 `파일명_review.pdf` 로 새로 저장

---

## 빠른 시작

```bash
npm install
npm run sample      # 테스트용 PDF 생성 (선택)
npm run dev         # 개발 모드 (Vite + Electron)
npm run dist        # 배포본 한 방에 → release\PaperMark-0.1.0-win64\ + .zip  (권장)
npm run pack:exe    # 단일 EXE       → release\PaperMark-0.1.0-portable.exe
```

사내 폐쇄망 배포 절차·보안 검토용 요약은 **[docs/배포안내.md](docs/배포안내.md)** 를 보세요.

`.pdf` 를 실행 파일로 끌어다 놓거나 "연결 프로그램"으로 지정하면 바로 열립니다.

### 배포 방식 선택 — 실행 속도 vs 파일 개수

실측(같은 PC, Windows 11):

| 방식 | 크기 | 실행 시간 |
| --- | --- | --- |
| **폴더 배포** (`PaperMark-0.1.0-win64` 폴더째 복사 → `PaperMark.exe`) | 368 MB (zip 137 MB) | **0.8 ~ 1.4초** |
| 단일 EXE (`PaperMark-...-portable.exe`) | 84 MB | 10~13초 |

단일 EXE 는 실행할 때마다 내용물을 임시 폴더로 풀기 때문에 **매번 10초 이상** 걸립니다
(압축을 끄고 368MB 로 만들어도 9.9초로 거의 같습니다 — 병목은 압축 해제가 아니라 복사입니다).
"실행 후 3초 이내" 기준을 지키려면 **폴더 배포**를 쓰세요. 사내 공유 폴더나 USB 에 폴더째 두고
`PaperMark.exe` 를 실행하면 되므로 설치는 여전히 필요 없습니다.
단일 EXE 는 메일 첨부처럼 파일 하나로 건네야 할 때만 쓰는 것을 권합니다.

---

## 기능

| 도구 | 단축키 | 동작 |
| --- | --- | --- |
| 선택 | `V` | 클릭해서 선택 / 끌어서 이동 / 모서리 핸들로 크기 조절 |
| 취소선 | `S` | **글자 위를 드래그**하면 그 줄에 맞춰 자동으로 선이 그어짐 |
| 형광펜 | `H` | 드래그한 글자 줄에 반투명 색 칠하기 (노랑·초록·분홍) |
| 텍스트 | `T` | 클릭 후 입력 (맑은 고딕, 크기·색 선택) |
| 자유펜 | `P` | 자유롭게 체크·동그라미 그리기 |
| 사각형 | `R` | 테두리 사각형 |
| 원 | `O` | 테두리 타원 |
| 화살표 | `A` | 끝점에 화살촉 |
| 가리기 | `B` | 영역을 흰색으로 덮고 빨간 테두리 표시 (원본은 그대로) |
| 번호 | `N` | ①②③… 자동 증가 마커 |
| 체크 | `C` | ☑ 체크박스 (더블클릭으로 ☑/☐ 전환) |
| 메모 | `M` | 노란 포스트잇 (자동 줄바꿈) |
| 스탬프 | `K` | 승인 / 확인 / 반려 / 검토완료 + 오늘 날짜 자동 |

기타 단축키

| 기능 | 키 |
| --- | --- |
| 열기 / 저장 / 인쇄 | `Ctrl+O` / `Ctrl+S` / `Ctrl+P` |
| 실행취소 / 다시실행 | `Ctrl+Z` / `Ctrl+Y` |
| 확대 / 축소 / 100% | `Ctrl +` / `Ctrl -` / `Ctrl 0` |
| 확대·축소 (마우스) | `Ctrl + 휠` |
| 선택 해제 → 선택 도구 | `Esc` |
| 선택한 주석 삭제 | `Delete` |

### 오른쪽 주석 목록 패널

주석을 남기면 오른쪽 목록에 자동으로 쌓입니다. 각 항목에 수정 의견을 적어 두고,
`요약 복사` 를 누르면 아래 형식으로 클립보드에 복사되어 메일·메신저에 바로 붙여넣을 수 있습니다.

```
계산서.pdf 검토 의견 (3건)
----------------------------------------
p.1  [1] 금액 수정 요망
p.1  [취소선] 담당자명 오타 — 확인 필요
p.2  [반려] 발행일 재확인
```

---

## 설계 메모

### 좌표계

모든 주석은 **PDF 사용자 공간(pt, 원점 좌하단)** 에 저장합니다.

- 화면 표시: `viewport.convertToViewportPoint()`
- 화면 → 저장: `viewport.convertToPdfPoint()`
- 파일 저장: pdf-lib 이 같은 좌표계를 쓰므로 변환 없이 그대로 사용

확대/축소·페이지 회전이 바뀌어도 주석 데이터는 그대로입니다.
회전된 페이지(`/Rotate 90` 등)에서도 글자 주석이 똑바로 서도록 `savePdf.ts` 의 `DOWN` 벡터로 앵커를 보정합니다.

### 취소선이 글자에 붙는 방식

`pdf.js` 의 `getTextContent()` 로 페이지의 글자 조각 위치를 사용자 공간 박스로 뽑아 두고,
드래그한 사각형과 겹치는 조각을 **기준선(baseline) 단위로 묶어** 줄마다 선 하나를 만듭니다
(`src/pdf/textLayer.ts`). 스캔본처럼 텍스트 레이어가 없으면 드래그한 위치에 직선을 긋습니다.
형광펜도 같은 로직을 씁니다.

### 왜 Fabric.js / Konva.js 를 쓰지 않았나

주석을 **순수 JSON 모델 + SVG 렌더링**으로 두면

- 실행취소/다시실행이 배열 스냅샷 교체로 끝나고,
- 댓글 패널·저장·인쇄가 같은 데이터를 그대로 읽으며,
- 캔버스 라이브러리 의존성과 번들 크기가 사라집니다.

선택/이동/리사이즈는 `measure.ts` 의 `hitTest` / `translateAnnot` 으로 직접 처리합니다.

### 글자 주석을 이미지로 저장하는 이유

pdf-lib 의 표준 폰트는 한글을 지원하지 않습니다. 한글 TTF 임베드는 시스템 폰트 파일 의존
(폐쇄망/포터블 환경에서 불안정)과 라이선스 문제를 동반하므로, 글자가 들어가는 주석
(텍스트·메모·스탬프·번호·체크)은 캔버스로 4배 슈퍼샘플링해 PNG 로 삽입합니다.
화면과 저장본이 100% 같은 모양이 되는 대신, **저장본에서 주석 글자는 검색/선택되지 않습니다**
(도장·메모 성격이므로 실무상 무방). 선·도형·형광펜은 모두 벡터로 저장됩니다.

---

## 프로젝트 구조

```
electron/main.cjs        Electron 메인 (파일 다이얼로그, 인쇄, 시작 인자 처리)
electron/preload.cjs     contextBridge 로 노출하는 최소 API
src/types.ts             주석 데이터 모델
src/measure.ts           글자 측정, 경계상자, 히트테스트, 이동
src/store.ts             zustand 스토어 + 실행취소/다시실행
src/pdf/pdfjs.ts         pdf.js 설정 및 문서 열기
src/pdf/textLayer.ts     글자 위치 추출 → 취소선/형광펜 스냅
src/export/canvasArt.ts  글자 주석 → PNG 렌더링
src/export/savePdf.ts    pdf-lib 로 주석 얹은 새 PDF 생성
src/ui/                  메뉴바 / 도구 레일 / 페이지 / 주석 레이어 / 댓글 패널
scripts/                 샘플 PDF·아이콘 생성, 스모크 테스트, 스크린샷
```

---

## 개발용 스크립트

```bash
npm run sample       # sample/sample-invoice.pdf 생성
npm run smoke        # 실제 Electron 렌더러에서 열기→주석→저장 파이프라인 검증
                     #   결과: sample/smoke-result.json, sample/sample-invoice_review.pdf
npm run interact     # 포인터 이벤트로 취소선 스냅·이동·실행취소 검증
                     #   결과: sample/interact-result.json
npm run interact:text   # 실제 입력 이벤트로 텍스트/메모 입력 검증
                     #   결과: sample/interact-text-result.json
npm run interact:close  # 창 닫기(X) 동작 검증. 실제 electron/main.cjs 를 그대로 구동한다
                     #   PAPERMARK_TEST_DIRTY=1 을 주면 "저장 안 한 변경 있음" 시나리오
                     #   결과: sample/interact-close-{clean,dirty}.json
npm run screenshot   # 앱 UI 스크린샷 → sample/ui.png
npm run icon         # build/icon.ico, build/icon.png 재생성
```

---

## 패키징 참고

`npm run pack` / `pack:exe` 는 `--config.win.signAndEditExecutable=false` 를 붙여 실행합니다.
electron-builder 의 코드서명 도구(winCodeSign)를 내려받아 푸는 과정에서 **심볼릭 링크 생성 권한**이
필요한데, 일반 사용자 계정에서는 실패하기 때문입니다.

- 그대로 쓰면: EXE 는 정상 동작하지만 **exe 자체의 아이콘·버전 정보는 기본값**입니다
  (창 아이콘은 `build/icon.png` 로 직접 지정하므로 앱 안에서는 제대로 보입니다).
- exe 아이콘·버전 정보까지 넣으려면: Windows **개발자 모드**를 켜거나 관리자 권한으로
  `npm run pack:signed` 를 실행하세요 (아이콘 원본은 `build/icon.ico`, `npm run icon` 으로 재생성).

`npm run pack:installer` 를 쓰면 NSIS 설치 프로그램이 만들어집니다.

---

## 2차 개발 후보

PDF 병합/분할, 페이지 삭제·회전, 서명·도장 PNG 삽입, OCR 검색,
최근 문서 목록, 다크모드, 다중 PDF 탭.
