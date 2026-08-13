// 저장된 PDF 를 이미지로 렌더링해 눈으로 확인하기 위한 개발용 스크립트
//   node_modules\electron\dist\electron.exe scripts/render-png.cjs <pdf> <out.png> [page]
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const PDF = args[0] ? path.resolve(args[0]) : path.join(ROOT, 'sample', 'sample-invoice_review.pdf')
const OUT = args[1] ? path.resolve(args[1]) : path.join(ROOT, 'sample', 'preview.png')
const PAGE = Number(args[2] || 1)

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1200, height: 900 })
  await win.loadFile(path.join(ROOT, 'dist', 'index.html'), { search: 'pmdebug=1' })

  const b64 = fs.readFileSync(PDF).toString('base64')
  const script = `(async () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
    await window.__pm.openPdf(bytes, 'preview.pdf');
    const pdf = window.__pm.useStore.getState().doc.pdf;
    const page = await pdf.getPage(${PAGE});
    const vp = page.getViewport({ scale: 1.5 });
    const c = document.createElement('canvas');
    c.width = vp.width; c.height = vp.height;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    return c.toDataURL('image/png').split(',')[1];
  })()`

  const data = await win.webContents.executeJavaScript(script, true)
  fs.writeFileSync(OUT, Buffer.from(data, 'base64'))
  app.exit(0)
})
