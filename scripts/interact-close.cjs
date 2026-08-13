// 창 닫기(X) 동작 통합 테스트 — 실제 electron/main.cjs 를 그대로 구동한다.
//   electron.exe scripts/interact-close.cjs                    → 변경 없음 시나리오
//   PAPERMARK_TEST_DIRTY=1 electron.exe scripts/interact-close.cjs → 변경 있음 시나리오
//
// dialog.showMessageBox 를 가로채 사용자의 선택을 흉내내고,
// 각 선택에서 창이 실제로 닫히는지/유지되는지 확인한다.
const electron = require('electron')
const { app, BrowserWindow, ipcMain } = electron
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const DIRTY = process.env.PAPERMARK_TEST_DIRTY === '1'
const OUT = path.join(ROOT, 'sample', `interact-close-${DIRTY ? 'dirty' : 'clean'}.json`)

const out = { scenario: DIRTY ? '저장하지 않은 변경 있음' : '변경 없음', steps: [], errors: [] }
const save = () => fs.writeFileSync(OUT, JSON.stringify({ ...out, ok: out.errors.length === 0 }, null, 2), 'utf8')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// 앱이 먼저 종료되더라도 결과가 남도록
app.on('before-quit', save)

// ── 대화상자 가로채기 ────────────────────────────────────────────────────────
let nextResponse = 2
let lastDialog = null
let dialogCount = 0
electron.dialog.showMessageBox = async (_win, opts) => {
  dialogCount += 1
  lastDialog = opts
  await wait(250) // 실제 사용자처럼 잠깐 열려 있는 상태를 만든다 (연타 테스트용)
  return { response: nextResponse, checkboxChecked: false }
}

// ── 실제 앱 부팅 ─────────────────────────────────────────────────────────────
require(path.join(ROOT, 'electron', 'main.cjs'))

const getWin = () => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed()) || null

async function waitForWindow() {
  for (let i = 0; i < 100 && !getWin(); i++) await wait(100)
  const w = getWin()
  if (!w) {
    out.errors.push('창이 뜨지 않음')
    save()
    app.exit(1)
  }
  // 창이 닫히면 앱이 곧바로 종료되므로, 닫힌 사실을 그 순간에 기록해 둔다
  w.once('closed', () => {
    out.closed = true
    out.steps.push('창이 실제로 닫힘 → 앱 종료')
    save()
  })
  await wait(1500)
  return w
}

/** 변경이 없으면 X 로 즉시 닫혀야 한다. (beforeunload 가 남아 있으면 여기서 막힌다) */
async function runClean() {
  const win = await waitForWindow()
  if (!win) return

  win.close()
  await wait(1000)

  const closed = !getWin()
  out.steps.push(`변경 없음 + X : 닫힘=${closed}, 대화상자=${dialogCount}회`)
  if (!closed) out.errors.push('저장할 변경이 없는데도 창이 닫히지 않음')
  if (dialogCount) out.errors.push('변경이 없는데 확인 대화상자가 떴음')
  save()
  app.exit(out.errors.length === 0 ? 0 : 1)
}

/** 변경이 있을 때의 세 갈래 동작 */
async function runDirty() {
  const win = await waitForWindow()
  if (!win) return

  // 렌더러가 보내는 것과 같은 IPC 로 "저장하지 않은 변경 있음" 상태를 만든다
  ipcMain.emit('set-dirty', {}, true)
  await wait(100)

  // 1) [취소] → 창 유지
  nextResponse = 2
  dialogCount = 0
  win.close()
  await wait(900)
  out.steps.push(
    `X + [취소] : 창유지=${!!getWin()}, 대화상자=${dialogCount}회, 버튼=${lastDialog ? JSON.stringify(lastDialog.buttons) : 'none'}`
  )
  if (!dialogCount) out.errors.push('저장하지 않은 변경이 있는데 확인 대화상자가 뜨지 않음 (조용히 닫기만 막히는 상태)')
  if (!getWin()) out.errors.push('[취소] 를 골랐는데 창이 닫힘')
  save()

  // 2) X 연타 → 대화상자는 하나만
  nextResponse = 2
  dialogCount = 0
  const w = getWin()
  if (w) {
    w.close()
    w.close()
    w.close()
  }
  await wait(1200)
  out.steps.push(`X 3연타 : 대화상자=${dialogCount}회, 창유지=${!!getWin()}`)
  if (dialogCount > 1) out.errors.push('X 를 연타하면 확인 대화상자가 여러 개 뜸: ' + dialogCount)
  save()

  // 3) [저장하지 않고 닫기] → 실제로 닫혀야 한다
  nextResponse = 1
  dialogCount = 0
  const w2 = getWin()
  if (w2) w2.close()
  await wait(1200)
  const closed = !getWin()
  out.steps.push(`X + [저장하지 않고 닫기] : 닫힘=${closed}`)
  if (!closed) out.errors.push('[저장하지 않고 닫기] 를 골랐는데 창이 닫히지 않음')
  save()
  app.exit(out.errors.length === 0 ? 0 : 1)
}

app.whenReady().then(() => (DIRTY ? runDirty() : runClean()))
