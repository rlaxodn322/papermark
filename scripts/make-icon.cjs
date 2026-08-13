// 앱 아이콘 생성:  electron.exe scripts/make-icon.cjs
// 캔버스로 PNG 를 그린 뒤 ICO 컨테이너로 감싼다(Vista 이상은 PNG 삽입 ICO 를 지원).
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const OUT_DIR = path.join(ROOT, 'build')

const DRAW = `(size) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const u = size / 256;

  // 배경 (둥근 사각형)
  const r = 52 * u;
  g.beginPath();
  g.moveTo(r, 0); g.arcTo(size, 0, size, size, r); g.arcTo(size, size, 0, size, r);
  g.arcTo(0, size, 0, 0, r); g.arcTo(0, 0, size, 0, r); g.closePath();
  const grad = g.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#2f61e8'); grad.addColorStop(1, '#1533a8');
  g.fillStyle = grad; g.fill();

  // 문서
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(66 * u, 44 * u); g.lineTo(150 * u, 44 * u); g.lineTo(192 * u, 86 * u);
  g.lineTo(192 * u, 212 * u); g.lineTo(66 * u, 212 * u); g.closePath();
  g.fill();
  g.fillStyle = '#c9d6f7';
  g.beginPath();
  g.moveTo(150 * u, 44 * u); g.lineTo(192 * u, 86 * u); g.lineTo(150 * u, 86 * u); g.closePath();
  g.fill();

  // 본문 줄
  g.fillStyle = '#9aa6c4';
  [110, 134, 158, 182].forEach((y, i) => {
    g.fillRect(88 * u, y * u, (i === 3 ? 52 : 82) * u, 9 * u);
  });

  // 빨간 취소선
  g.strokeStyle = '#e11d1d';
  g.lineWidth = 11 * u;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(76 * u, 138 * u); g.lineTo(184 * u, 138 * u);
  g.stroke();

  return c.toDataURL('image/png').split(',')[1];
}`

function icoFromPngs(pngs) {
  const count = pngs.length
  const dir = Buffer.alloc(6 + 16 * count)
  dir.writeUInt16LE(0, 0)
  dir.writeUInt16LE(1, 2)
  dir.writeUInt16LE(count, 4)
  let offset = dir.length
  pngs.forEach((p, i) => {
    const e = 6 + 16 * i
    dir.writeUInt8(p.size >= 256 ? 0 : p.size, e)
    dir.writeUInt8(p.size >= 256 ? 0 : p.size, e + 1)
    dir.writeUInt8(0, e + 2)
    dir.writeUInt8(0, e + 3)
    dir.writeUInt16LE(1, e + 4)
    dir.writeUInt16LE(32, e + 6)
    dir.writeUInt32LE(p.buf.length, e + 8)
    dir.writeUInt32LE(offset, e + 12)
    offset += p.buf.length
  })
  return Buffer.concat([dir, ...pngs.map((p) => p.buf)])
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 400, height: 400 })
  await win.loadURL('data:text/html,<body></body>')

  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const pngs = []
  for (const size of sizes) {
    const b64 = await win.webContents.executeJavaScript(`(${DRAW})(${size})`, true)
    pngs.push({ size, buf: Buffer.from(b64, 'base64') })
  }

  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), icoFromPngs(pngs))
  fs.writeFileSync(path.join(OUT_DIR, 'icon.png'), pngs[pngs.length - 1].buf)
  app.exit(0)
})
