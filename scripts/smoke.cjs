// PaperMark 스모크 테스트: 실제 Electron 렌더러에서 열기 → 주석 → 저장 파이프라인을 검증
const { app, BrowserWindow, session } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = 'C:\\Users\\taewoo\\papermark'
const SAMPLE = path.join(ROOT, 'sample', 'sample-invoice.pdf')
const OUT = path.join(ROOT, 'sample', 'sample-invoice_review.pdf')

app.whenReady().then(async () => {
  // 배포본과 동일하게 외부 네트워크를 차단한 상태에서 전 과정이 동작하는지 확인한다.
  const blocked = []
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (details, cb) => {
      blocked.push(details.url)
      cb({ cancel: true })
    }
  )

  const win = new BrowserWindow({
    show: false,
    width: 1400,
    height: 900,
    webPreferences: { contextIsolation: true, nodeIntegration: false, offscreen: false },
  })

  const logs = []
  win.webContents.on('console-message', (_e, level, msg) => logs.push(`[${level}] ${msg}`))

  await win.loadFile(path.join(ROOT, 'dist', 'index.html'), { search: 'pmdebug=1' })

  const b64 = fs.readFileSync(SAMPLE).toString('base64')

  const script = `(async () => {
    const out = { steps: [] };
    try {
      const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
      await window.__pm.openPdf(bytes, 'sample-invoice.pdf');
      const st = window.__pm.useStore.getState();
      out.steps.push('opened: pages=' + st.doc.numPages + ' size=' + JSON.stringify(st.doc.sizes[0]));

      const boxes = await window.__pm.getTextBoxes(st.doc.pdf, 1);
      out.steps.push('textBoxes=' + boxes.length);
      out.sampleBox = boxes.slice(0, 3).map(b => b.str + '@' + b.x.toFixed(0) + ',' + b.baseline.toFixed(0));

      // "Hong Gil Dong" (Manager 행) 위를 드래그했다고 가정
      const sel = { x: 185, y: 455, w: 200, h: 20 };
      const lines = window.__pm.strikeLinesFor(boxes, sel);
      out.strikeLines = lines;
      const hl = window.__pm.highlightRectsFor(boxes, { x: 185, y: 557, w: 200, h: 20 });
      out.highlightRects = hl;

      const A = [];
      A.push({ id:'s1', page:1, kind:'strike', color:'#e11d1d', width:2,
        lines: lines.length ? lines : [[185,465,320,465]] });
      A.push({ id:'h1', page:1, kind:'highlight', color:'#ffe600',
        rects: hl.length ? hl : [{x:185,y:557,w:200,h:14}] });
      A.push({ id:'t1', page:1, kind:'text', color:'#e11d1d', x:340, y:475, size:14, text:'금액 수정 요망\\n담당자 확인' });
      A.push({ id:'n1', page:1, kind:'note', color:'#fff2a8', x:340, y:600, size:11, text:'세금계산서 발행일이 마감 이후입니다. 재발행 바랍니다.' });
      A.push({ id:'#1', page:1, kind:'number', color:'#e11d1d', x:60, y:475, n:1, size:16 });
      A.push({ id:'c1', page:1, kind:'check', color:'#1d4ed8', x:60, y:600, size:14, checked:true });
      A.push({ id:'k1', page:1, kind:'stamp', color:'#e11d1d', x:400, y:790, size:16, label:'검토완료', withDate:true, date:'2026-08-03' });
      A.push({ id:'r1', page:1, kind:'rect', color:'#1d4ed8', width:2, rect:{x:180,y:520,w:220,h:24} });
      A.push({ id:'e1', page:1, kind:'ellipse', color:'#15803d', width:2, rect:{x:180,y:660,w:220,h:26} });
      A.push({ id:'a1', page:1, kind:'arrow', color:'#e11d1d', width:2, from:[500,600], to:[410,540] });
      A.push({ id:'p1', page:1, kind:'pen', color:'#1d4ed8', width:2,
        points:[[100,300],[130,340],[160,300],[190,340],[220,300]] });
      A.push({ id:'v1', page:2, kind:'cover', color:'#e11d1d', width:1, rect:{x:180,y:520,w:220,h:24} });
      A.push({ id:'t2', page:2, kind:'text', color:'#111827', x:200, y:400, size:12, text:'2페이지 확인 완료' });

      const t0 = performance.now();
      const outBytes = await window.__pm.buildAnnotatedPdf(st.doc.bytes, A);
      out.steps.push('exported bytes=' + outBytes.length + ' in ' + Math.round(performance.now() - t0) + 'ms');
      out.originalUntouched = st.doc.bytes.length;

      // 저장본을 다시 열어 페이지 수가 유지되는지 확인
      const check = await window.__pm.openPdf(outBytes.slice(0), 'check.pdf').then(
        () => window.__pm.useStore.getState().doc.numPages
      );
      out.steps.push('reopened saved file: pages=' + check);

      out.b64 = btoa(String.fromCharCode(...new Uint8Array(outBytes)));
      out.ok = true;
    } catch (e) {
      out.ok = false;
      out.error = String(e && e.stack || e);
    }
    return out;
  })()`

  let res
  try {
    res = await win.webContents.executeJavaScript(script, true)
  } catch (e) {
    fs.writeFileSync(
      path.join(ROOT, 'sample', 'smoke-result.json'),
      JSON.stringify({ ok: false, execError: String(e), console: logs }, null, 2),
      'utf8'
    )
    app.exit(1)
    return
  }

  if (res.b64) {
    fs.writeFileSync(OUT, Buffer.from(res.b64, 'base64'))
    delete res.b64
  }
  res.console = logs
  res.blockedNetworkRequests = blocked
  if (blocked.length) res.ok = false
  // Windows 의 Electron 은 GUI 서브시스템이라 stdout 이 콘솔에 붙지 않는다 → 파일로 남긴다.
  fs.writeFileSync(path.join(ROOT, 'sample', 'smoke-result.json'), JSON.stringify(res, null, 2), 'utf8')
  app.exit(res.ok ? 0 : 1)
})
