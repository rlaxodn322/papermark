// 앱 UI 스크린샷:  electron.exe scripts/screenshot.cjs [pdf] [out.png]
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const PDF = args[0] ? path.resolve(args[0]) : path.join(ROOT, 'sample', 'sample-invoice.pdf')
const OUT = args[1] ? path.resolve(args[1]) : path.join(ROOT, 'sample', 'ui.png')

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: true,
    width: 1440,
    height: 900,
    backgroundColor: '#eceef1',
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  })
  await win.loadFile(path.join(ROOT, 'dist', 'index.html'), { search: 'pmdebug=1' })

  const b64 = fs.readFileSync(PDF).toString('base64')
  await win.webContents.executeJavaScript(
    `(async () => {
       const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
       await window.__pm.openPdf(bytes, '${path.basename(PDF)}');
       const st = window.__pm.useStore.getState();
       st.setTool('strike');
       st.setAnnots([
         { id:'x1', page:1, kind:'strike', color:'#e11d1d', width:2, lines:[[190,465.6,268.7,465.6]] },
         { id:'x2', page:1, kind:'highlight', color:'#ffe600', rects:[{x:190,y:561,w:84.7,h:13.4}] },
         { id:'x3', page:1, kind:'number', color:'#e11d1d', x:60, y:478, n:1, size:16 },
         { id:'x4', page:1, kind:'number', color:'#e11d1d', x:60, y:580, n:2, size:16 },
         { id:'x5', page:1, kind:'note', color:'#fff2a8', x:350, y:600, size:11, text:'세금계산서 발행일이 마감 이후입니다. 재발행 바랍니다.' },
         { id:'x6', page:1, kind:'stamp', color:'#e11d1d', x:400, y:800, size:16, label:'검토완료', withDate:true, date:'2026-08-03' },
       ]);
       st.patchLive('x1', { note: '담당자명 오타 — 확인 필요' });
       st.patchLive('x2', { note: '금액 수정 요망' });
       return true;
     })()`,
    true
  )
  await wait(2500)
  const img = await win.capturePage()
  fs.writeFileSync(OUT, img.toPNG())
  app.exit(0)
})
