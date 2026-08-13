// 마우스 조작 시나리오 테스트: 실제 포인터 이벤트로 취소선/형광펜/도형/실행취소를 검증
//   electron.exe scripts/interact.cjs
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const PDF = path.join(ROOT, 'sample', 'sample-invoice.pdf')
const OUT = path.join(ROOT, 'sample', 'interact-result.json')

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: true, width: 1440, height: 900 })
  await win.loadFile(path.join(ROOT, 'dist', 'index.html'), { search: 'pmdebug=1' })

  const b64 = fs.readFileSync(PDF).toString('base64')
  await win.webContents.executeJavaScript(
    `(async () => {
       const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
       await window.__pm.openPdf(bytes, 'sample-invoice.pdf');
       window.__pm.useStore.getState().setScale(1);
       return true;
     })()`,
    true
  )
  await wait(2000)

  const script = `(async () => {
    const out = { steps: [], errors: [] };
    try {
    const st = () => window.__pm.useStore.getState();
    const page = document.querySelector('.pm-page-wrap[data-page="1"] .pm-page');
    if (!page) { out.errors.push('page element not found'); return out; }

    const rect = page.getBoundingClientRect();
    const s = st().scale;
    const pageH = st().doc.sizes[0].h;
    const V = (ux, uy) => ({ x: rect.left + ux * s, y: rect.top + (pageH - uy) * s });

    const fire = (type, p) => page.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 0, buttons: 1, pointerId: 1, isPrimary: true
    }));
    window.__errs = [];
    window.addEventListener('error', (e) => window.__errs.push(String(e.message)));
    const drag = async (from, to) => {
      fire('pointerdown', V(from[0], from[1]));
      await new Promise(r => setTimeout(r, 20));
      fire('pointermove', V((from[0] + to[0]) / 2, (from[1] + to[1]) / 2));
      await new Promise(r => setTimeout(r, 20));
      fire('pointermove', V(to[0], to[1]));
      await new Promise(r => setTimeout(r, 20));
      const n0 = st().annots.length;
      fire('pointerup', V(to[0], to[1]));
      const n1 = st().annots.length;
      await new Promise(r => setTimeout(r, 120));
      out.steps.push('drag counts before=' + n0 + ' sync=' + n1 + ' after=' + st().annots.length);
    };
    // 도구를 바꾼 뒤에는 React 리렌더(=DOM 핸들러 교체)를 기다려야 한다.
    const setTool = async (t) => {
      st().setTool(t);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    };
    const click = async (u) => {
      fire('pointerdown', V(u[0], u[1]));
      await new Promise(r => setTimeout(r, 20));
      fire('pointerup', V(u[0], u[1]));
      await new Promise(r => setTimeout(r, 60));
    };

    // 1) 취소선: "Hong Gil Dong" 위를 드래그
    await setTool('strike');
    await drag([185, 456], [300, 476]);
    const a1 = st().annots[st().annots.length - 1];
    out.steps.push('strike: ' + JSON.stringify(a1 && { kind: a1.kind, lines: a1.lines }));
    if (!a1 || a1.kind !== 'strike' || a1.lines.length !== 1) out.errors.push('취소선이 글자에 스냅되지 않음');

    // 2) 형광펜: "1,375,000 KRW" (Total 행, baseline 496)
    await setTool('highlight');
    await drag([185, 492], [300, 508]);
    const a2 = st().annots[st().annots.length - 1];
    out.steps.push('highlight: ' + JSON.stringify(a2 && { kind: a2.kind, rects: a2.rects }));
    if (!a2 || a2.kind !== 'highlight' || !a2.rects.length) out.errors.push('형광펜 실패');
    // 글자에 스냅됐다면 드래그한 폭(115)이 아니라 글자 폭에 맞춰 좁아져야 한다
    if (a2 && a2.rects[0] && a2.rects[0].w > 110) out.errors.push('형광펜이 글자에 스냅되지 않음: w=' + a2.rects[0].w);

    // 3) 사각형
    await setTool('rect');
    await drag([420, 400], [520, 450]);
    const a3 = st().annots[st().annots.length - 1];
    out.steps.push('rect: ' + JSON.stringify(a3 && { kind: a3.kind, rect: a3.rect }));
    if (!a3 || a3.kind !== 'rect') out.errors.push('사각형 실패');

    // 4) 번호 마커 두 개 (자동 증가 확인)
    await setTool('number');
    await click([60, 470]);
    await click([60, 520]);
    const nums = st().annots.filter(a => a.kind === 'number').map(a => a.n);
    out.steps.push('numbers: ' + JSON.stringify(nums));
    if (nums.join() !== '1,2') out.errors.push('번호 자동 증가 실패: ' + nums.join());

    // 5) 선택 도구로 사각형을 집어 이동
    await setTool('select');
    await drag([470, 425], [490, 445]);
    const moved = st().annots.find(a => a.id === a3.id);
    const dx = moved.rect.x - a3.rect.x, dy = moved.rect.y - a3.rect.y;
    out.steps.push('moved rect by ' + dx.toFixed(1) + ',' + dy.toFixed(1));
    if (Math.abs(dx - 20) > 1.5 || Math.abs(dy - 20) > 1.5) out.errors.push('이동 오차: ' + dx + ',' + dy);

    // 6) 히트테스트: 빈 곳 클릭 시 선택 해제
    await click([560, 250]);
    if (st().selected !== null) out.errors.push('빈 곳 클릭했는데 선택이 유지됨');

    // 7) 실행취소 / 다시실행 — 직전 동작은 "이동" 이므로 위치가 원래대로 돌아와야 한다
    const rectX = (id) => st().annots.find(a => a.id === id).rect.x;
    const xMoved = rectX(a3.id);
    st().undo();
    const xUndo = rectX(a3.id);
    st().redo();
    const xRedo = rectX(a3.id);
    out.steps.push('undo/redo x: ' + xMoved.toFixed(1) + ' -> ' + xUndo.toFixed(1) + ' -> ' + xRedo.toFixed(1));
    if (Math.abs(xUndo - a3.rect.x) > 0.01) out.errors.push('실행취소가 이동을 되돌리지 못함')
    if (Math.abs(xRedo - xMoved) > 0.01) out.errors.push('다시실행이 이동을 복원하지 못함')

    // 주석 추가에 대한 실행취소도 확인
    const n = st().annots.length;
    st().undo(); st().undo();
    if (st().annots.length !== n - 1) out.errors.push('주석 추가 실행취소 실패: ' + st().annots.length + ' (기대 ' + (n - 1) + ')')
    st().redo(); st().redo()
    if (st().annots.length !== n) out.errors.push('다시실행 실패');

    out.total = st().annots.length;
    } catch (e) {
      out.errors.push('THROWN: ' + String(e && e.stack || e));
      out.dump = window.__pm.useStore.getState().annots.map(a => a.kind);
    }
    out.windowErrors = window.__errs || [];
    out.ok = out.errors.length === 0;
    return out;
  })()`

  let res
  try {
    res = await win.webContents.executeJavaScript(script, true)
  } catch (e) {
    res = { ok: false, execError: String(e && e.stack) }
  }
  fs.writeFileSync(OUT, JSON.stringify(res, null, 2), 'utf8')
  app.exit(res.ok ? 0 : 1)
})
