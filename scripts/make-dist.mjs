// 폐쇄망 배포용 묶음 만들기:  node scripts/make-dist.mjs
//   release/win-unpacked  →  release/PaperMark-<version>-win64/  (+ 사용법.txt, PaperMark 실행.bat)
//                         →  release/PaperMark-<version>-win64.zip
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const NAME = `PaperMark-${pkg.version}-win64`

const src = path.join(ROOT, 'release', 'win-unpacked')
const dst = path.join(ROOT, 'release', NAME)
const zip = path.join(ROOT, 'release', `${NAME}.zip`)

if (!fs.existsSync(path.join(src, 'PaperMark.exe'))) {
  console.error('release\\win-unpacked 가 없습니다. 먼저 `npm run pack` 을 실행하세요.')
  process.exit(1)
}

fs.rmSync(dst, { recursive: true, force: true })
fs.rmSync(zip, { force: true })
fs.cpSync(src, dst, { recursive: true })

const README = `PaperMark ${pkg.version} — PDF 검토/주석 프로그램
================================================================

■ 실행 방법
  이 폴더 안의  PaperMark.exe  를 더블클릭하세요. 설치는 필요 없습니다.
  (PDF 파일을 PaperMark.exe 위로 끌어다 놓아도 바로 열립니다.)

■ 처음 실행할 때 "Windows에서 PC를 보호했습니다" 창이 뜨면
  [추가 정보] → [실행] 을 누르세요. 사내에서 만든 프로그램이라
  마이크로소프트 서명이 없어서 나오는 안내이며, 한 번만 누르면 됩니다.

■ 기본 사용법 (5분이면 익숙해집니다)
  1. PDF 를 창 안으로 끌어다 놓거나 [열기] 를 누릅니다.
  2. 왼쪽에서 도구를 고릅니다.
       취소선  잘못된 글자 위를 드래그  → 그 줄에 자동으로 빨간 선
       형광펜  글자 위를 드래그         → 반투명 색칠
       텍스트  클릭 후 입력             → 수정 요청 메모
       번호    클릭                     → (1)(2)(3) 자동 증가
       스탬프  클릭                     → 승인/확인/반려/검토완료 + 오늘 날짜
       가리기  드래그                   → 영역을 흰색으로 덮고 빨간 테두리
  3. 오른쪽 [주석 목록] 에 수정 의견을 적어 두면
     [요약 복사] 로 메일·메신저에 그대로 붙여넣을 수 있습니다.
  4. [저장] 을 누르면 원본은 그대로 두고
     "파일명_review.pdf" 라는 새 파일로 저장됩니다.
     [인쇄] 는 주석이 포함된 상태로 인쇄합니다.

■ 스캔 — 복합기까지 갔다 오지 않기
  [스캔] 버튼을 누르면 상황에 맞는 창이 열립니다.

  A. 이 PC 에 스캐너가 잡혀 있으면 → 자리에서 바로 스캔합니다.
     원고를 급지대에 올리고 [스캔 시작] 만 누르면 전부 스캔해서
     하나의 PDF 로 묶어 바로 열어 줍니다. (기본 200dpi 회색조)

  B. 스캐너가 안 잡히면 → [스캔 폴더에서 받기] 를 쓰세요.
     복합기에서 [스캔 → PC 저장] 으로 지정한 공유 폴더에 보내면,
     파일이 도착하는 대로 자동으로 열립니다.
     폴더는 처음 한 번만 지정하면 되고, 창을 닫아도 계속 기다립니다.

  ※ 스캔본은 글자 정보가 없어서 취소선이 글자에 자동으로 붙지 않고
     드래그한 자리에 그어집니다. 정상 동작입니다.

■ PDF 합치기
  [열기] 옆의 [▾] 를 누르면
    - PDF 뒤에 붙이기  : 지금 보고 있는 문서 뒤에 다른 PDF 를 이어 붙입니다.
                         이미 달아 둔 주석은 그대로 남습니다.
    - 여러 PDF 합치기  : 파일을 여러 개 골라 순서를 정해 하나로 만듭니다.
                         (합치면 새 문서로 열리므로 주석은 먼저 저장하세요)

■ 자주 쓰는 단축키
  Ctrl+O 열기 / Ctrl+S 저장 / Ctrl+P 인쇄
  Ctrl+Z 실행취소 / Ctrl+Y 다시실행
  Ctrl+휠 확대·축소 / Ctrl+0 실제 크기
  Delete 선택한 주석 삭제 / Esc 선택 도구로

■ 안내
  - 원본 PDF 는 어떤 경우에도 수정되지 않습니다.
  - 인터넷에 연결하지 않으며, 외부 통신은 프로그램 차원에서 차단돼 있습니다.
  - 이 폴더는 통째로 복사해야 동작합니다. PaperMark.exe 만 따로 옮기면 실행되지 않습니다.
`

const LAUNCH_BAT = `@echo off
rem 네트워크 공유 폴더/USB 에서 복사한 파일에 붙는 차단 표시를 없애고 실행합니다.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-ChildItem -Path '%~dp0' -Recurse -File | Unblock-File" >nul 2>&1
start "" "%~dp0PaperMark.exe" %*
`

// 내 PC 로 복사 + 차단 해제 + 바탕화면 바로가기. 관리자 권한 없이 동작한다.
const INSTALL_BAT = `@echo off
setlocal
chcp 949 >nul
set "SRC=%~dp0"
set "DST=%LOCALAPPDATA%\\Programs\\PaperMark"

echo.
echo  PaperMark 를 아래 위치에 설치합니다. (관리자 권한 불필요)
echo    %DST%
echo.

if exist "%DST%" rmdir /s /q "%DST%"
mkdir "%DST%" 2>nul
robocopy "%SRC%." "%DST%" /E /NFL /NDL /NJH /NJS /NP >nul

powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-ChildItem -Path '%DST%' -Recurse -File | Unblock-File" >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(New-Object -COM WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\\PaperMark.lnk'); $s.TargetPath='%DST%\\PaperMark.exe'; $s.WorkingDirectory='%DST%'; $s.Save()" >nul 2>&1

if exist "%DST%\\PaperMark.exe" (
  echo  설치 완료. 바탕화면의 PaperMark 아이콘을 실행하세요.
) else (
  echo  설치 실패. 이 폴더를 통째로 C:\\PaperMark 에 복사한 뒤 PaperMark.exe 를 실행하세요.
)
echo.
pause
`

const crlf = (s) => s.replace(/\r?\n/g, '\r\n')

/**
 * .bat 은 cmd.exe 가 시스템 ANSI 코드페이지(한국어 Windows = CP949)로 읽는다.
 * Node 는 cp949 인코딩을 지원하지 않으므로 PowerShell 로 변환한다.
 * (한글 파일명을 PowerShell 인자로 넘기면 또 깨지므로 ASCII 임시 파일을 거친다.)
 */
function writeAnsiFile(destPath, content) {
  const inTmp = path.join(ROOT, 'release', '_enc_in.tmp')
  const outTmp = path.join(ROOT, 'release', '_enc_out.tmp')
  // cmd.exe 는 CRLF 를 기대한다. LF 만 있으면 명령이 쪼개져 파싱이 깨진다.
  fs.writeFileSync(inTmp, crlf(content), 'utf8')
  execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    `$enc=[Text.Encoding]::GetEncoding([Globalization.CultureInfo]::CurrentCulture.TextInfo.ANSICodePage);` +
      `[IO.File]::WriteAllText("${outTmp}", [IO.File]::ReadAllText("${inTmp}", [Text.Encoding]::UTF8), $enc)`,
  ])
  fs.writeFileSync(destPath, fs.readFileSync(outTmp))
  fs.rmSync(inTmp, { force: true })
  fs.rmSync(outTmp, { force: true })
}

fs.writeFileSync(path.join(dst, '사용법.txt'), '﻿' + crlf(README), 'utf8')
writeAnsiFile(path.join(dst, 'PaperMark 실행.bat'), LAUNCH_BAT)
writeAnsiFile(path.join(dst, '내 PC에 설치.bat'), INSTALL_BAT)

// 압축 — electron-builder 가 함께 설치한 7za 를 쓰고, 없으면 PowerShell 로 대체
const seven = path.join(ROOT, 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe')
try {
  if (fs.existsSync(seven)) {
    execFileSync(seven, ['a', '-tzip', '-mx=7', zip, dst], { stdio: 'ignore' })
  } else {
    execFileSync('powershell', [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${dst}' -DestinationPath '${zip}' -CompressionLevel Optimal`,
    ])
  }
} catch (e) {
  console.error('압축 실패:', e.message)
  process.exit(1)
}

const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`
console.log(`폴더 : ${dst}`)
console.log(`압축 : ${zip}  (${mb(fs.statSync(zip).size)})`)
