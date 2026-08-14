'use strict'

/**
 * 스캔 지원 (Windows 전용).
 *
 * 두 갈래를 모두 제공한다.
 *   A. WIA 직접 스캔 — Windows 내장 이미지 획득 API 를 PowerShell 로 호출한다.
 *      스캐너가 이 PC 에 장치로 등록돼 있어야 한다. 추가 설치물 없음.
 *   B. 스캔 폴더 감시 — 복합기가 공유 폴더에 떨군 파일을 폴링으로 찾아 알려 준다.
 *      드라이버가 없어도 되고, A 가 실패했을 때의 대비책이기도 하다.
 *
 * 폐쇄망 원칙: 둘 다 외부 통신을 하지 않는다. A 는 로컬 장치 API, B 는 파일 시스템만 쓴다.
 */

const { app, dialog } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')

/** PATH 오염과 무관하게 항상 시스템 PowerShell 을 쓴다 */
const PS_EXE = process.env.SystemRoot
  ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  : 'powershell.exe'

/** 폴더 감시가 받아 주는 확장자 */
const WATCH_EXT = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.bmp'])

// ─── PowerShell 실행 ─────────────────────────────────────────────────────────

/**
 * -EncodedCommand 로 넘긴다. 스크립트 파일을 만들지 않으므로 실행 정책(ExecutionPolicy)
 * 에 걸리지 않는다. (AppLocker / 제한된 언어 모드까지 피하지는 못한다)
 */
function runPs(script, { timeout = 30000, onLine } = {}) {
  return new Promise((resolve) => {
    const b64 = Buffer.from(script, 'utf16le').toString('base64')
    const ps = spawn(PS_EXE, ['-NoProfile', '-NonInteractive', '-EncodedCommand', b64], {
      windowsHide: true,
    })

    let out = ''
    let err = ''
    let buf = ''
    let killed = false

    const timer = setTimeout(() => {
      killed = true
      try {
        ps.kill()
      } catch {
        /* noop */
      }
    }, timeout)

    ps.stdout.setEncoding('utf8')
    ps.stderr.setEncoding('utf8')

    ps.stdout.on('data', (d) => {
      out += d
      if (!onLine) return
      buf += d
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim()
        buf = buf.slice(i + 1)
        if (line) onLine(line)
      }
    })
    ps.stderr.on('data', (d) => {
      err += d
    })

    ps.on('error', (e) => {
      clearTimeout(timer)
      resolve({ ok: false, out, err: String((e && e.message) || e) })
    })
    ps.on('close', () => {
      clearTimeout(timer)
      if (onLine && buf.trim()) onLine(buf.trim())
      resolve({ ok: !killed, out, err: killed ? '시간이 너무 오래 걸려 중단했습니다.' : err })
    })
  })
}

/** PowerShell 문자열 리터럴로 안전하게 감싼다 */
function psStr(v) {
  return `'${String(v).replace(/'/g, "''")}'`
}

const UTF8_HEADER = `
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
`

// ─── A. WIA 직접 스캔 ────────────────────────────────────────────────────────

const LIST_SCRIPT = `${UTF8_HEADER}
try {
  $dm = New-Object -ComObject WIA.DeviceManager
} catch {
  Write-Output 'ERR|WIA(Windows 이미지 획득) 를 사용할 수 없습니다.'
  exit 1
}
$list = @()
foreach ($d in $dm.DeviceInfos) {
  if ($d.Type -ne 1) { continue }   # 1 = 스캐너
  $name = ''
  foreach ($p in $d.Properties) { if ($p.Name -eq 'Name') { $name = [string]$p.Value } }
  if (-not $name) { $name = '스캐너' }
  $list += [pscustomobject]@{ id = [string]$d.DeviceID; name = $name }
}
Write-Output ('OK|' + (ConvertTo-Json -InputObject @($list) -Compress))
`

/** 등록된 스캐너 목록. 없으면 빈 배열 */
async function listDevices() {
  const res = await runPs(LIST_SCRIPT, { timeout: 20000 })
  const line = res.out.split(/\r?\n/).find((l) => l.startsWith('OK|') || l.startsWith('ERR|'))
  if (!line) return { ok: false, devices: [], error: res.err || 'PowerShell 을 실행하지 못했습니다.' }
  if (line.startsWith('ERR|')) return { ok: false, devices: [], error: line.slice(4) }
  try {
    const parsed = JSON.parse(line.slice(3))
    return { ok: true, devices: Array.isArray(parsed) ? parsed : [parsed] }
  } catch {
    return { ok: false, devices: [], error: '스캐너 목록을 읽지 못했습니다.' }
  }
}

/**
 * WIA 속성 ID 메모
 *   장치 3088 = 급지 방식 (1 자동급지 / 2 평판 / 4 양면 — 자동급지와 OR)
 *   장치 3087 = 스캔할 장 수 (0 = 급지대가 빌 때까지)
 *   항목 6146 = 색상 의도 (1 컬러 / 2 회색 / 4 흑백)
 *   항목 6147/6148 = 가로·세로 해상도(DPI)
 *   항목 6149/6150 = 스캔 시작 위치, 6151/6152 = 스캔 크기(픽셀)
 */
function scanScript(dir, opts) {
  const intent = opts.mode === 'color' ? 1 : opts.mode === 'gray' ? 2 : 4
  // 0 이면 급지 방식을 건드리지 않는다(= 평판 1장)
  const handling = opts.source === 'adf' ? 1 : opts.source === 'duplex' ? 5 : 0
  const dpi = Math.max(75, Math.min(600, Number(opts.dpi) || 200))
  const maxPages = Math.max(1, Math.min(500, Number(opts.maxPages) || 200))

  return `${UTF8_HEADER}
$dm = New-Object -ComObject WIA.DeviceManager
$info = $null
foreach ($d in $dm.DeviceInfos) { if ([string]$d.DeviceID -eq ${psStr(opts.deviceId)}) { $info = $d } }
if ($null -eq $info) { Write-Output 'ERR|스캐너를 찾을 수 없습니다. 전원과 연결을 확인하세요.'; exit 1 }

try { $dev = $info.Connect() } catch { Write-Output ('ERR|스캐너에 연결하지 못했습니다. ' + $_.Exception.Message); exit 1 }

function SetP($obj, $id, $v) { try { $obj.Properties.Item($id).Value = $v } catch {} }

$handling = ${handling}
if ($handling -ne 0) { SetP $dev '3088' $handling; SetP $dev '3087' 0 }

$item = $dev.Items.Item(1)
SetP $item '6146' ${intent}
SetP $item '6147' ${dpi}
SetP $item '6148' ${dpi}
SetP $item '6149' 0
SetP $item '6150' 0
# A4 전체가 잡히도록 스캔 크기를 해상도에 맞춰 다시 잡는다 (드라이버가 거부하면 무시된다)
SetP $item '6151' ([int](${dpi} * 8.27))
SetP $item '6152' ([int](${dpi} * 11.69))

$fmt = '{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}'   # JPEG
$n = 0
while ($n -lt ${maxPages}) {
  $img = $null
  try {
    $img = $item.Transfer($fmt)
  } catch {
    $e = $_.Exception
    while ($e.InnerException) { $e = $e.InnerException }
    $hr = 0
    try { $hr = [int]$e.HResult } catch {}
    if ($n -gt 0) { break }                       # 급지대가 비었을 뿐 — 지금까지 받은 건 살린다
    if ($hr -eq -2145320957) { Write-Output 'ERR|급지대에 원고가 없습니다. 원고를 올리고 다시 시도하세요.'; exit 1 }
    if ($hr -eq -2145320958) { Write-Output 'ERR|용지가 걸렸습니다. 원고를 빼고 다시 시도하세요.'; exit 1 }
    Write-Output ('ERR|스캔에 실패했습니다. ' + $e.Message)
    exit 1
  }
  $n++
  $p = Join-Path ${psStr(dir)} ('page-{0:d3}.jpg' -f $n)
  try { $img.SaveFile($p) } catch { Write-Output ('ERR|스캔 이미지를 저장하지 못했습니다. ' + $_.Exception.Message); exit 1 }
  Write-Output ('PAGE|' + $p)
  try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($img) } catch {}
  if ($handling -eq 0) { break }                  # 평판은 1 장만
}
Write-Output ('DONE|' + $n)
`
}

/** 스캔 실행. 결과 이미지는 임시 폴더에 남고, 렌더러가 다 읽은 뒤 cleanup 을 부른다. */
async function runScan(opts, onProgress) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'papermark-scan-'))
  const files = []
  let error = null

  const res = await runPs(scanScript(dir, opts), {
    timeout: 10 * 60 * 1000,
    onLine: (line) => {
      if (line.startsWith('PAGE|')) {
        files.push(line.slice(5))
        onProgress(files.length)
      } else if (line.startsWith('ERR|')) {
        error = line.slice(4)
      }
    },
  })

  if (!res.ok && !error) error = res.err || '스캔을 실행하지 못했습니다.'
  if (error && !files.length) {
    cleanup(dir)
    return { ok: false, dir: null, files: [], error }
  }
  if (!files.length) {
    cleanup(dir)
    return { ok: false, dir: null, files: [], error: '스캔된 페이지가 없습니다.' }
  }
  return { ok: true, dir, files, error: null }
}

function cleanup(dir) {
  if (!dir) return
  try {
    fs.rmSync(dir, { recursive: true, force: true })
  } catch {
    /* 임시 폴더라 실패해도 무시 */
  }
}

// ─── B. 스캔 폴더 감시 ───────────────────────────────────────────────────────

/**
 * fs.watch 는 SMB 공유 폴더에서 신호를 놓치는 경우가 있어 폴링으로 간다.
 * 파일이 다 써지기 전에 열면 깨진 PDF 를 잡으므로, 크기가 한 주기 동안
 * 변하지 않아야 "완성" 으로 본다.
 */
let watcher = null

function stopWatch() {
  if (watcher) clearInterval(watcher.timer)
  watcher = null
}

function startWatch(dir, send) {
  stopWatch()
  if (!dir) return { ok: false, error: '감시할 폴더를 먼저 지정하세요.' }

  let initial
  try {
    initial = fs.readdirSync(dir)
  } catch (e) {
    return { ok: false, error: `폴더를 읽지 못했습니다.\n${(e && e.message) || e}` }
  }

  // 감시를 시작하기 전에 이미 있던 파일은 무시한다 (지난 스캔이 쏟아지지 않도록)
  const seen = new Set(initial.map((f) => f.toLowerCase()))
  const sizes = new Map()
  let misses = 0

  const tick = () => {
    let names
    try {
      names = fs.readdirSync(dir)
      misses = 0
    } catch {
      // 공유 폴더가 잠깐 끊길 수 있다. 연달아 실패할 때만 알린다.
      if (++misses >= 5) {
        stopWatch()
        send({ type: 'error', message: '감시 폴더에 접근할 수 없습니다. 연결을 확인하세요.' })
      }
      return
    }

    for (const name of names) {
      const key = name.toLowerCase()
      if (seen.has(key)) continue
      if (!WATCH_EXT.has(path.extname(key))) continue

      const full = path.join(dir, name)
      let st
      try {
        st = fs.statSync(full)
      } catch {
        continue
      }
      if (!st.isFile()) continue

      const prev = sizes.get(key)
      if (prev === undefined || prev !== st.size || st.size === 0) {
        sizes.set(key, st.size) // 아직 쓰는 중
        continue
      }
      seen.add(key)
      sizes.delete(key)
      send({ type: 'file', path: full, name })
    }
  }

  watcher = { dir, timer: setInterval(tick, 1500) }
  return { ok: true, error: null }
}

// ─── 설정 저장 ───────────────────────────────────────────────────────────────

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json')
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) || {}
  } catch {
    return {}
  }
}

function writeSettings(patch) {
  const next = { ...readSettings(), ...(patch || {}) }
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true })
    fs.writeFileSync(settingsPath(), JSON.stringify(next, null, 2), 'utf8')
  } catch {
    /* 설정은 있으면 좋은 것 — 실패해도 앱은 계속 동작한다 */
  }
  return next
}

// ─── IPC 등록 ────────────────────────────────────────────────────────────────

function register(ipcMain, getWindow) {
  const send = (channel, payload) => {
    const w = getWindow()
    if (w && !w.isDestroyed()) w.webContents.send(channel, payload)
  }

  ipcMain.handle('scan-devices', () => listDevices())

  ipcMain.handle('scan-run', (_e, opts) => runScan(opts || {}, (n) => send('scan-progress', n)))

  ipcMain.handle('scan-cleanup', (_e, dir) => {
    // 임시 폴더만 지운다 — 다른 경로가 들어오면 무시
    if (typeof dir === 'string' && dir.startsWith(path.join(os.tmpdir(), 'papermark-scan-'))) cleanup(dir)
  })

  ipcMain.handle('pick-folder', async () => {
    const w = getWindow()
    const res = await dialog.showOpenDialog(w ?? undefined, {
      title: '스캔 폴더 선택',
      properties: ['openDirectory'],
    })
    return res.canceled ? null : res.filePaths[0] ?? null
  })

  ipcMain.handle('watch-start', (_e, dir) => startWatch(dir, (msg) => send('watch-event', msg)))
  ipcMain.handle('watch-stop', () => {
    stopWatch()
  })

  ipcMain.handle('get-settings', () => readSettings())
  ipcMain.handle('set-settings', (_e, patch) => writeSettings(patch))

  app.on('before-quit', stopWatch)
}

module.exports = { register, stopWatch }
