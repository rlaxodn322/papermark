'use strict'

const { contextBridge, ipcRenderer, webUtils } = require('electron')

/** Buffer/Uint8Array 를 렌더러가 다루기 쉬운 Uint8Array 로 정규화 */
function toBytes(v) {
  if (!v) return null
  return v instanceof Uint8Array ? v : new Uint8Array(v)
}

function normalizeFile(res) {
  if (!res) return null
  return { path: res.path, name: res.name, data: toBytes(res.data) }
}

contextBridge.exposeInMainWorld('papermark', {
  isElectron: true,

  startupFile: async () => normalizeFile(await ipcRenderer.invoke('startup-file')),
  readFile: async (filePath) => normalizeFile(await ipcRenderer.invoke('read-file', filePath)),
  openDialog: async () => normalizeFile(await ipcRenderer.invoke('open-dialog')),

  openManyDialog: async () => {
    const res = await ipcRenderer.invoke('open-many-dialog')
    return (res || []).map(normalizeFile).filter(Boolean)
  },

  saveDialog: (defaultPath, data) => ipcRenderer.invoke('save-dialog', defaultPath, data),
  showInFolder: (filePath) => ipcRenderer.invoke('show-in-folder', filePath),
  printPdf: (data) => ipcRenderer.invoke('print-pdf', data),
  confirmClose: (message) => ipcRenderer.invoke('confirm-close', message),
  quit: () => ipcRenderer.send('quit-app'),

  /** Electron 32+ 에서는 File.path 가 사라져 webUtils 로 실제 경로를 얻는다. */
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || null
    } catch {
      return null
    }
  },

  onOpenPath: (cb) => {
    const handler = (_e, p) => cb(p)
    ipcRenderer.on('open-path', handler)
    return () => ipcRenderer.removeListener('open-path', handler)
  },

  // ── 스캔 ──────────────────────────────────────────────────────────────────
  scanDevices: () => ipcRenderer.invoke('scan-devices'),
  scanRun: (opts) => ipcRenderer.invoke('scan-run', opts),
  scanCleanup: (dir) => ipcRenderer.invoke('scan-cleanup', dir),
  onScanProgress: (cb) => {
    const handler = (_e, n) => cb(n)
    ipcRenderer.on('scan-progress', handler)
    return () => ipcRenderer.removeListener('scan-progress', handler)
  },

  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  watchStart: (dir) => ipcRenderer.invoke('watch-start', dir),
  watchStop: () => ipcRenderer.invoke('watch-stop'),
  onWatchEvent: (cb) => {
    const handler = (_e, msg) => cb(msg)
    ipcRenderer.on('watch-event', handler)
    return () => ipcRenderer.removeListener('watch-event', handler)
  },

  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (patch) => ipcRenderer.invoke('set-settings', patch),

  setDirty: (v) => ipcRenderer.send('set-dirty', !!v),
  forceClose: () => ipcRenderer.send('force-close'),
  onSaveAndClose: (cb) => {
    const handler = () => cb()
    ipcRenderer.on('save-and-close', handler)
    return () => ipcRenderer.removeListener('save-and-close', handler)
  },
})
