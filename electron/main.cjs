'use strict'

const { app, BrowserWindow, dialog, ipcMain, session, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const { pathToFileURL } = require('node:url')
const scan = require('./scan.cjs')

const DEV_URL = process.env.VITE_DEV_SERVER_URL

/**
 * Chromium 캐시는 기본값이 %APPDATA%(Roaming) 이라 로밍 프로필을 쓰는 사내 PC 에서는
 * 로그온/로그오프 때마다 수십 MB 가 서버와 동기화된다. 로컬 프로필로 옮긴다.
 */
if (process.env.LOCALAPPDATA) {
  app.setPath('userData', path.join(process.env.LOCALAPPDATA, 'PaperMark'))
}

/** @type {BrowserWindow|null} */
let mainWindow = null
/** 시작 인자로 넘어온 PDF 경로 (탐색기에서 "연결 프로그램"으로 실행한 경우) */
let pendingOpenPath = firstPdfArg(process.argv)
/** 저장하지 않은 주석이 있는지 (렌더러가 알려준다) */
let isDirty = false
/** 확인 절차를 마쳤으니 그냥 닫으라는 표시 */
let allowClose = false
/** 확인 대화상자가 이미 떠 있는지 — X 를 연타해도 창이 여러 개 뜨지 않게 한다 */
let closePromptOpen = false

function firstPdfArg(argv) {
  for (const a of argv.slice(1)) {
    if (typeof a === 'string' && a.toLowerCase().endsWith('.pdf') && fs.existsSync(a)) return a
  }
  return null
}

/**
 * 폐쇄망 배포용 잠금장치.
 * 이 앱은 원래 외부와 통신하지 않지만(모든 리소스가 내장), 보안 검토를 단순하게 만들고
 * 실수로 외부 요청이 생기는 것을 막기 위해 http/https/ws 를 세션 수준에서 전부 차단한다.
 * 개발 모드(Vite dev server)에서는 적용하지 않는다.
 */
function blockOutboundNetwork() {
  if (DEV_URL) return
  const filter = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }
  session.defaultSession.webRequest.onBeforeRequest(filter, (details, callback) => {
    console.warn('[PaperMark] 외부 네트워크 요청 차단:', details.url)
    callback({ cancel: true })
  })
}

function appIcon() {
  // 서명/리소스 편집 없이 패키징하면 exe 아이콘이 기본값이 되므로 창 아이콘을 직접 지정한다.
  const p = path.join(__dirname, '..', 'build', 'icon.png')
  return fs.existsSync(p) ? p : undefined
}

function createWindow() {
  mainWindow = new BrowserWindow({
    icon: appIcon(),
    width: 1400,
    height: 940,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#f3f4f6',
    autoHideMenuBar: true,
    show: false,
    title: 'PaperMark',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  })

  mainWindow.setMenuBarVisibility(false)
  mainWindow.once('ready-to-show', () => mainWindow && mainWindow.show())

  if (DEV_URL) {
    mainWindow.loadURL(DEV_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  // 외부 링크는 기본 브라우저로
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) {
      shell.openExternal(url)
      return { action: 'deny' }
    }
    return { action: 'allow' }
  })

  // 저장하지 않은 주석이 있으면 확인 후 닫는다.
  // (렌더러의 beforeunload 로 막으면 Electron 은 대화상자 없이 닫기만 취소해서
  //  "X 를 눌러도 아무 반응이 없는" 상태가 된다.)
  mainWindow.on('close', (e) => {
    if (allowClose || !isDirty || !mainWindow) return
    e.preventDefault()
    if (closePromptOpen) return
    closePromptOpen = true

    dialog
      .showMessageBox(mainWindow, {
        type: 'warning',
        buttons: ['저장 후 닫기', '저장하지 않고 닫기', '취소'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
        message: '저장하지 않은 주석이 있습니다.',
        detail: '원본은 그대로 두고 "파일명_review.pdf" 로 저장합니다.',
      })
      .then(({ response }) => {
        closePromptOpen = false
        if (!mainWindow) return
        if (response === 0) {
          // 렌더러가 저장을 마치면 force-close 로 다시 알려 준다
          mainWindow.webContents.send('save-and-close')
        } else if (response === 1) {
          allowClose = true
          mainWindow.close()
        }
      })
      .catch(() => {
        // 대화상자를 띄우지 못하면 닫기를 막지 않는다 (절대 갇히지 않도록)
        closePromptOpen = false
        allowClose = true
        if (mainWindow) mainWindow.close()
      })
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// ─── 단일 인스턴스 ────────────────────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    const file = firstPdfArg(argv)
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
      if (file) mainWindow.webContents.send('open-path', file)
    }
  })

  app.whenReady().then(() => {
    blockOutboundNetwork()
    createWindow()
  })

  app.on('window-all-closed', () => app.quit())
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}

// ─── IPC ─────────────────────────────────────────────────────────────────────

ipcMain.handle('startup-file', () => {
  const p = pendingOpenPath
  pendingOpenPath = null
  if (!p) return null
  return { path: p, name: path.basename(p), data: fs.readFileSync(p) }
})

ipcMain.handle('read-file', (_e, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return null
  return { path: filePath, name: path.basename(filePath), data: fs.readFileSync(filePath) }
})

ipcMain.handle('open-dialog', async () => {
  const res = await dialog.showOpenDialog(mainWindow ?? undefined, {
    title: 'PDF 열기',
    filters: [{ name: 'PDF 문서', extensions: ['pdf'] }],
    properties: ['openFile'],
  })
  if (res.canceled || !res.filePaths[0]) return null
  const p = res.filePaths[0]
  return { path: p, name: path.basename(p), data: fs.readFileSync(p) }
})

ipcMain.handle('open-many-dialog', async () => {
  const res = await dialog.showOpenDialog(mainWindow ?? undefined, {
    title: '합칠 PDF 선택 (여러 개 가능)',
    filters: [{ name: 'PDF 문서', extensions: ['pdf'] }],
    properties: ['openFile', 'multiSelections'],
  })
  if (res.canceled) return []
  return res.filePaths.map((p) => ({ path: p, name: path.basename(p), data: fs.readFileSync(p) }))
})

ipcMain.handle('save-dialog', async (_e, defaultPath, data) => {
  const res = await dialog.showSaveDialog(mainWindow ?? undefined, {
    title: '주석 포함 저장',
    defaultPath,
    filters: [{ name: 'PDF 문서', extensions: ['pdf'] }],
  })
  if (res.canceled || !res.filePath) return null
  fs.writeFileSync(res.filePath, Buffer.from(data))
  return res.filePath
})

ipcMain.handle('show-in-folder', (_e, filePath) => {
  if (filePath && fs.existsSync(filePath)) shell.showItemInFolder(filePath)
})

ipcMain.handle('print-pdf', async (_e, data) => {
  const tmp = path.join(os.tmpdir(), `papermark-print-${process.pid}-${Date.now()}.pdf`)
  fs.writeFileSync(tmp, Buffer.from(data))

  const win = new BrowserWindow({
    width: 900,
    height: 1100,
    autoHideMenuBar: true,
    icon: appIcon(),
    title: '인쇄 미리보기 — PaperMark',
    webPreferences: { plugins: true, contextIsolation: true, nodeIntegration: false },
  })

  win.on('closed', () => {
    fs.promises.unlink(tmp).catch(() => {})
  })

  await win.loadURL(pathToFileURL(tmp).toString())
  // PDF 뷰어 플러그인이 첫 페이지를 그릴 시간을 준다.
  setTimeout(() => {
    if (win.isDestroyed()) return
    try {
      win.webContents.print({ silent: false, printBackground: true }, () => {})
    } catch {
      /* 실패해도 창은 열려 있으므로 Ctrl+P 로 인쇄 가능 */
    }
  }, 800)

  return true
})

ipcMain.handle('confirm-close', async (_e, message) => {
  const res = await dialog.showMessageBox(mainWindow ?? undefined, {
    type: 'warning',
    buttons: ['저장하지 않고 계속', '취소'],
    defaultId: 1,
    cancelId: 1,
    message,
  })
  return res.response === 0
})

ipcMain.on('set-dirty', (_e, v) => {
  isDirty = !!v
})

ipcMain.on('force-close', () => {
  allowClose = true
  if (mainWindow) mainWindow.close()
})

ipcMain.on('quit-app', () => {
  if (mainWindow) mainWindow.close()
  else app.quit()
})

// 스캔(WIA 직접 스캔 · 스캔 폴더 감시)과 설정 저장은 electron/scan.cjs 로 분리
scan.register(ipcMain, () => mainWindow)
