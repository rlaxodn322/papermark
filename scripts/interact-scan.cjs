// 스캔·병합 통합 검증 — 실제 Electron 렌더러 + 실제 IPC 브리지로 확인한다.
//   npm run interact:scan   →  sample/interact-scan-result.json
//
// 확인 항목
//   1) 뒤에 붙이기: 페이지가 늘어나고 기존 주석의 page 번호가 그대로인가
//   2) 병합: 페이지 범위 선택이 반영되는가
//   3) 이미지 → PDF: 픽셀 크기가 dpi 대로 pt 로 환산되는가
//   4) 스캔 폴더 감시: 감시 전 파일은 무시하고, 새 파일은 다 써진 뒤에 알리는가
//   5) WIA 브리지: PowerShell 호출이 실제로 왕복하는가 (스캐너가 없어도 ok:true 여야 한다)
const { app, BrowserWindow, ipcMain } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const SAMPLE = path.join(ROOT, 'sample', 'sample-invoice.pdf')
const OUT = path.join(ROOT, 'sample', 'interact-scan-result.json')

const out = { steps: [], errors: [] }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const ok = (label, cond, detail) => {
  out.steps.push(`${cond ? 'OK  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!cond) out.errors.push(label)
}
const save = () => fs.writeFileSync(OUT, JSON.stringify({ ...out, ok: out.errors.length === 0 }, null, 2), 'utf8')

let win = null
require(path.join(ROOT, 'electron', 'scan.cjs')).register(ipcMain, () => win)

// main.cjs 는 띄우지 않으므로 앱이 쓰는 최소 핸들러만 흉내낸다
ipcMain.handle('startup-file', () => null)
ipcMain.handle('read-file', (_e, p) =>
  p && fs.existsSync(p) ? { path: p, name: path.basename(p), data: fs.readFileSync(p) } : null
)

app.whenReady().then(async () => {
  if (!fs.existsSync(SAMPLE)) {
    out.errors.push('sample/sample-invoice.pdf 가 없습니다. npm run sample 을 먼저 실행하세요.')
    save()
    app.exit(1)
    return
  }

  win = new BrowserWindow({
    show: false,
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(ROOT, 'electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  const logs = []
  win.webContents.on('console-message', (_e, level, msg) => logs.push(`[${level}] ${msg}`))
  await win.loadFile(path.join(ROOT, 'dist', 'index.html'), { search: 'pmdebug=1' })

  const run = (js) => win.webContents.executeJavaScript(js, true)
  const b64 = fs.readFileSync(SAMPLE).toString('base64')

  try {
    // 실패해도 네이티브 대화상자에서 멈추지 않도록
    await run(`window.alert = (m) => { (window.__alerts = window.__alerts || []).push(String(m)) }; true`)

    // ── 1) 붙이기: 주석이 살아남는가 ────────────────────────────────────────
    const merge = await run(`(async () => {
      const P = window.__pm, S = P.useStore
      const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0))
      await P.openPdf(bytes.slice(0), 'sample-invoice.pdf')
      const base = S.getState().doc.numPages

      // 첫 페이지와 마지막 페이지에 주석을 하나씩
      S.getState().commit([
        { id: 'a', page: 1, kind: 'rect', color: '#e11d1d', width: 2, rect: { x: 100, y: 100, w: 80, h: 20 } },
        { id: 'b', page: base, kind: 'number', color: '#e11d1d', x: 60, y: 400, n: 1, size: 16 },
      ])
      const before = S.getState().annots.map(a => a.id + '@' + a.page).join(',')

      await P.appendBytes(bytes.slice(0), 'sample-invoice.pdf')
      const s1 = S.getState()
      const after = s1.annots.map(a => a.id + '@' + a.page).join(',')

      await P.appendBytes(bytes.slice(0), 'sample-invoice.pdf')
      const s2 = S.getState()

      // 붙인 결과에 주석을 얹어 저장 → 다시 열기
      const outBytes = await P.buildAnnotatedPdf(s2.doc.bytes, s2.annots)
      await P.openPdf(outBytes.slice(0), 'check.pdf')
      const reopened = S.getState().doc.numPages

      return { base, before, after, pages1: s1.doc.numPages, name1: s1.doc.name, dirty1: s1.dirty,
               pages2: s2.doc.numPages, name2: s2.doc.name, reopened, alerts: window.__alerts || [] }
    })()`)

    ok('붙이기 — 페이지가 늘어난다', merge.pages1 === merge.base * 2, `${merge.base} → ${merge.pages1}`)
    ok('붙이기 — 기존 주석의 page 번호가 그대로다', merge.before === merge.after, merge.after)
    ok('붙이기 — 저장 안 한 상태로 표시된다', merge.dirty1 === true)
    ok('붙이기 — 이름이 _외1건 으로 바뀐다', merge.name1 === 'sample-invoice_외1건.pdf', merge.name1)
    ok('붙이기 — 두 번째는 _외2건', merge.name2 === 'sample-invoice_외2건.pdf', merge.name2)
    ok('붙이기 — 주석 얹어 저장한 파일이 다시 열린다', merge.reopened === merge.base * 3, `${merge.reopened}p`)
    ok('붙이기 — 오류 없음', (merge.alerts || []).length === 0, JSON.stringify(merge.alerts))

    // ── 2) 병합 + 페이지 범위 ───────────────────────────────────────────────
    const ranged = await run(`(async () => {
      const P = window.__pm
      const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0))
      const total = await P.countPages(bytes.slice(0))
      const merged = await P.mergePdfs([
        { bytes: bytes.slice(0), indices: [0] },
        { bytes: bytes.slice(0) },
      ])
      return { total, range: P.parseRange('1-2,5', total), merged: await P.countPages(merged) }
    })()`)
    ok('병합 — 1페이지만 + 전체', ranged.merged === 1 + ranged.total, `${ranged.merged}p`)
    ok('병합 — 페이지 범위 파싱', JSON.stringify(ranged.range) === JSON.stringify([0, 1]), JSON.stringify(ranged.range))

    // ── 3) 이미지 → PDF ─────────────────────────────────────────────────────
    const img = await run(`(async () => {
      const P = window.__pm
      const c = document.createElement('canvas')
      c.width = 400; c.height = 600
      const g = c.getContext('2d')
      g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 600)
      g.fillStyle = '#000'; g.fillRect(40, 40, 320, 60)
      const blob = await new Promise(r => c.toBlob(r, 'image/png'))
      const png = new Uint8Array(await blob.arrayBuffer())
      const pdf = await P.imagesToPdf([png, png], { dpi: 200 })
      await P.openPdf(pdf.slice(0), 'scan.pdf')
      const s = P.useStore.getState()
      return { pages: s.doc.numPages, size: s.doc.sizes[0], bytes: pdf.length }
    })()`)
    ok('이미지→PDF — 장수만큼 페이지', img.pages === 2, `${img.pages}p`)
    ok(
      '이미지→PDF — 200dpi 400x600px → 144x216pt',
      Math.abs(img.size.w - 144) < 0.6 && Math.abs(img.size.h - 216) < 0.6,
      `${img.size.w.toFixed(1)} x ${img.size.h.toFixed(1)}`
    )

    // ── 4) 스캔 폴더 감시 ───────────────────────────────────────────────────
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'papermark-watchtest-'))
    fs.copyFileSync(SAMPLE, path.join(dir, 'old.pdf')) // 감시 시작 전부터 있던 파일
    await run(`window.__watch = []; window.papermark.onWatchEvent(e => window.__watch.push(e)); true`)
    const started = await run(`window.papermark.watchStart(${JSON.stringify(dir)})`)
    ok('감시 — 시작', started.ok === true, started.error || '')

    // 천천히 써지는 파일을 흉내낸다 (다 써지기 전에 알리면 깨진 PDF 를 잡는다)
    const full = fs.readFileSync(SAMPLE)
    const target = path.join(dir, 'new.pdf')
    fs.writeFileSync(target, full.subarray(0, Math.floor(full.length / 2)))
    await wait(1800)
    const early = await run(`window.__watch.length`)
    fs.appendFileSync(target, full.subarray(Math.floor(full.length / 2)))

    let events = []
    for (let i = 0; i < 40; i++) {
      events = await run(`window.__watch`)
      if (events.length) break
      await wait(500)
    }
    ok('감시 — 다 써지기 전에는 알리지 않는다', early === 0, `${early}건`)
    ok('감시 — 새 파일을 알린다', events.length === 1 && events[0].name === 'new.pdf', JSON.stringify(events))
    ok(
      '감시 — 감시 시작 전부터 있던 파일은 무시한다',
      !events.some((e) => e.name === 'old.pdf'),
      events.map((e) => e.name).join(',')
    )
    if (events[0]?.path) {
      const sizeOnNotify = fs.statSync(events[0].path).size
      ok('감시 — 알린 시점에 파일이 완전하다', sizeOnNotify === full.length, `${sizeOnNotify}/${full.length}`)
    }

    // App 이 알림을 받아 실제로 문서를 여는지 (감시 → 열기 전 과정)
    let opened = null
    for (let i = 0; i < 20; i++) {
      opened = await run(`(() => { const s = window.__pm.useStore.getState()
        return { name: s.doc && s.doc.name, last: s.watch.last, alerts: window.__alerts || [] } })()`)
      if (opened.name === 'new.pdf') break
      await wait(300)
    }
    ok('감시 → 열기 — 받은 파일이 문서로 열린다', opened.name === 'new.pdf', JSON.stringify(opened))

    await run(`window.papermark.watchStop()`)
    fs.rmSync(dir, { recursive: true, force: true })

    // ── 5) WIA(PowerShell) 브리지 왕복 ──────────────────────────────────────
    const t0 = Date.now()
    const dev = await run(`window.papermark.scanDevices()`)
    ok('WIA — PowerShell 왕복 성공', dev.ok === true, dev.error || `${dev.devices.length}대, ${Date.now() - t0}ms`)
    out.scanners = dev.devices

    out.console = logs
  } catch (e) {
    out.errors.push(String((e && e.stack) || e))
  }

  save()
  app.exit(out.errors.length ? 1 : 0)
})
