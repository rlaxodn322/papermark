// 텍스트/메모 입력 시나리오 테스트 — 실제 입력 이벤트(sendInputEvent)로 검증한다.
// JS 로 만든 MouseEvent 는 untrusted 라 포커스 이동 같은 기본 동작이 일어나지 않아
// "클릭하면 입력창이 바로 사라진다" 류의 버그를 잡지 못한다.
//   electron.exe scripts/interact-text.cjs
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const PDF = path.join(ROOT, 'sample', 'sample-invoice.pdf')
const OUT = path.join(ROOT, 'sample', 'interact-text-result.json')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: true, width: 1440, height: 900 })
  const wc = win.webContents
  await win.loadFile(path.join(ROOT, 'dist', 'index.html'), { search: 'pmdebug=1' })
  // 창 포커스가 없으면 입력 테스트가 불안정해진다 — 명시적으로 앞으로 가져온다
  win.show()
  win.moveTop()
  win.focus()
  wc.focus()
  await wait(600)

  const js = (code) => wc.executeJavaScript(code, true)

  const b64 = fs.readFileSync(PDF).toString('base64')
  await js(`(async () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
    await window.__pm.openPdf(bytes, 'sample-invoice.pdf');
    window.__pm.useStore.getState().setScale(1);
    return true;
  })()`)
  await wait(2000)

  // 페이지 화면 좌표계 준비
  const geom = await js(`(() => {
    const st = window.__pm.useStore.getState();
    const r = document.querySelector('.pm-page-wrap[data-page="1"] .pm-page').getBoundingClientRect();
    return { left: r.left, top: r.top, scale: st.scale, pageH: st.doc.sizes[0].h };
  })()`)
  const V = (ux, uy) => ({
    x: Math.round(geom.left + ux * geom.scale),
    y: Math.round(geom.top + (geom.pageH - uy) * geom.scale),
  })

  /** 진짜 클릭 (기본 동작 포함) */
  async function click(ux, uy) {
    const p = V(ux, uy)
    wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y })
    wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 })
    await wait(40)
    wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 })
    await wait(150)
  }
  async function dblclick(ux, uy) {
    const p = V(ux, uy)
    wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y })
    for (const n of [1, 2]) {
      wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: n })
      wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: n })
      await wait(30)
    }
    await wait(200)
  }
  const setTool = async (t) => {
    await js(`window.__pm.useStore.getState().setTool('${t}')`)
    await wait(120)
  }
  const editorState = () =>
    js(`(() => {
      const ta = document.querySelector('.pm-editor');
      return { exists: !!ta, focused: document.activeElement === ta, winFocus: document.hasFocus(),
               active: document.activeElement ? document.activeElement.className || document.activeElement.tagName : null,
               value: ta ? ta.value : null };
    })()`)
  /** 입력창이 나타날 때까지 기다렸다가 입력한다. 끝까지 안 나타나면 false. */
  async function typeInto(text) {
    for (let i = 0; i < 40; i++) {
      if (await js(`!!document.querySelector('.pm-editor')`)) break
      await wait(25)
    }
    const ok = await js(`(() => {
      const ta = document.querySelector('.pm-editor');
      if (!ta) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, ${JSON.stringify(text)});
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return ta.value === ${JSON.stringify(text)};
    })()`)
    if (!ok) out.errors.push(`입력창에 "${text}" 를 넣지 못함 (입력창 없음)`)
    await wait(60)
    return ok
  }
  const annots = () => js(`window.__pm.useStore.getState().annots.map(a => ({ kind: a.kind, text: a.text }))`)

  /** 클릭 직후 입력창이 나타났다 사라지는지 시간대별로 관찰 */
  async function trace(label, ux, uy) {
    const p = V(ux, uy)
    await js(`(() => {
      window.__trace = [];
      const tag = (el) => !el ? 'null' : (el.className && typeof el.className === 'string' ? el.className.split(' ')[0] : el.tagName);
      const log = (e) => window.__trace.push(
        e.type + ' target=' + tag(e.target) + ' related=' + tag(e.relatedTarget) +
        ' editorInDom=' + !!document.querySelector('.pm-editor') + ' active=' + tag(document.activeElement)
      );
      if (window.__unhook) window.__unhook();
      const types = ['pointerdown','mousedown','focusin','focusout','mouseup','click'];
      types.forEach(t => document.addEventListener(t, log, true));
      window.__unhook = () => types.forEach(t => document.removeEventListener(t, log, true));
      window.__mo && window.__mo.disconnect();
      window.__mo = new MutationObserver(() => {
        window.__trace.push('  ↳ dom editor=' + !!document.querySelector('.pm-editor'));
      });
      window.__mo.observe(document.body, { childList: true, subtree: true });
    })()`)
    wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y })
    wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 })
    await wait(40)
    wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 })
    // 입력창이 나타났다 사라지는지 25ms 간격으로 관찰
    const timeline = []
    for (let i = 0; i < 24; i++) {
      timeline.push((await js(`!!document.querySelector('.pm-editor')`)) ? '1' : '0')
      await wait(25)
    }
    out.steps.push(`[${label}] 입력창 존재 타임라인(25ms 간격): ${timeline.join('')}`)
    const info = await js(`(() => {
      const st = window.__pm.useStore.getState();
      window.__mo.disconnect();
      window.__unhook && window.__unhook();
      const ta = document.querySelector('.pm-editor');
      return { tool: st.tool, annots: st.annots.length,
               editor: !!ta, focused: document.activeElement === ta,
               trace: (window.__trace || []).slice(0, 16) };
    })()`)
    out.steps.push(`[${label}] ` + JSON.stringify(info))
    return info
  }

  const out = { steps: [], errors: [] }
  try {
    // 창 포커스가 없으면 사용자가 실제로 조작하는 상황이 아니다 → 결과를 신뢰할 수 없음
    if (!(await js('document.hasFocus()'))) {
      out.errors.push('테스트 창이 포커스를 얻지 못함 — 다른 창을 닫고 다시 실행하세요')
      out.envIssue = true
    }
    // ── 1. 텍스트 도구로 클릭 → 입력창이 살아 있어야 한다 ──────────────────
    await setTool('text')
    await trace('첫 텍스트', 330, 470)
    const e1 = await editorState()
    out.steps.push(`텍스트 클릭 직후: exists=${e1.exists} focused=${e1.focused} active=${e1.active}`)
    if (!e1.exists) out.errors.push('텍스트 도구로 클릭했지만 입력창이 사라짐/생기지 않음')
    else if (!e1.focused) out.errors.push('입력창이 생겼지만 포커스가 없음 → 타이핑 불가 (active=' + e1.active + ')')

    // ── 2. 입력 후 다른 곳 클릭으로 확정 ──────────────────────────────────
    if (e1.exists) {
      await typeInto('금액 수정 요망')
      await wait(60)
      await click(520, 300)
      const list = await annots()
      out.steps.push('확정 후 주석: ' + JSON.stringify(list))
      const t = list.filter((a) => a.kind === 'text')
      if (t.length !== 1 || t[0].text !== '금액 수정 요망') out.errors.push('텍스트 주석이 저장되지 않음')
    }

    // ── 3. 입력창 안을 클릭해도 닫히지 않아야 한다 ────────────────────────
    await setTool('text')
    await trace('두번째 텍스트', 330, 560)
    const e2 = await editorState()
    if (e2.exists) {
      await typeInto('삭제 대상')
      await wait(60)
      // 입력창 내부 좌표를 구해 그 안을 클릭
      const box = await js(`(() => { const r = document.querySelector('.pm-editor').getBoundingClientRect(); return { x: r.left + 8, y: r.top + 8 }; })()`)
      wc.sendInputEvent({ type: 'mouseDown', x: Math.round(box.x), y: Math.round(box.y), button: 'left', clickCount: 1 })
      wc.sendInputEvent({ type: 'mouseUp', x: Math.round(box.x), y: Math.round(box.y), button: 'left', clickCount: 1 })
      await wait(150)
      const e3 = await editorState()
      out.steps.push(`입력창 내부 클릭 후: exists=${e3.exists} value=${JSON.stringify(e3.value)}`)
      if (!e3.exists) out.errors.push('입력창 안을 클릭했더니 편집이 종료됨 (커서 이동/선택 불가)')
      await js(`document.querySelector('.pm-editor') && document.querySelector('.pm-editor').blur()`)
      await wait(120)
    } else {
      out.errors.push('두 번째 텍스트 입력창이 생기지 않음')
    }

    // ── 4. 메모 도구 ──────────────────────────────────────────────────────
    await setTool('note')
    await trace('메모', 330, 640)
    const e4 = await editorState()
    out.steps.push(`메모 클릭 직후: exists=${e4.exists} focused=${e4.focused}`)
    if (!e4.exists) out.errors.push('메모 도구로 클릭했지만 입력창이 사라짐')
    else {
      await typeInto('발행일 확인 바랍니다')
      await wait(60)
      await click(520, 300)
      const list = await annots()
      if (!list.some((a) => a.kind === 'note')) out.errors.push('메모 주석이 저장되지 않음')
      out.steps.push('메모 확정 후: ' + JSON.stringify(list))
    }

    // ── 4-b. 연달아 여러 곳에 적기 (클릭 한 번에 확정 + 다음 입력창 열기) ──
    const before = (await annots()).filter((a) => a.kind === 'text').length
    await setTool('text')
    await click(430, 700)
    await typeInto('연속 입력 1')
    await click(430, 660) // 확정 + 새 입력창
    const e4b = await editorState()
    out.steps.push(`연달아 클릭: exists=${e4b.exists} value=${JSON.stringify(e4b.value)}`)
    if (!e4b.exists) out.errors.push('확정용 클릭이 다음 입력창을 열지 않음 (죽은 클릭)')
    if (e4b.value) out.errors.push('새 입력창에 이전 내용이 남아 있음: ' + e4b.value)

    if (e4b.exists) {
      await typeInto('연속 입력 2')
      await setTool('select')
      await click(560, 760) // 빈 곳 클릭으로 마지막 입력 확정
      const list = await annots()
      const texts = list.filter((a) => a.kind === 'text').map((a) => a.text)
      out.steps.push(`연속 입력 후 text: ${JSON.stringify(texts)} (이전 ${before}개)`)
      if (texts.length !== before + 2) out.errors.push('연속 입력이 모두 저장되지 않음: ' + JSON.stringify(texts))
    }

    // ── 5. 기존 텍스트 더블클릭 수정 ──────────────────────────────────────
    await setTool('select')
    const t0 = await js(`(() => { const a = window.__pm.useStore.getState().annots.find(a => a.kind === 'text'); return a ? { x: a.x, y: a.y } : null; })()`)
    if (t0) {
      await dblclick(t0.x + 6, t0.y - 7)
      const e5 = await editorState()
      out.steps.push(`더블클릭 수정: exists=${e5.exists} value=${JSON.stringify(e5.value)}`)
      if (!e5.exists) out.errors.push('기존 텍스트를 더블클릭해도 수정창이 열리지 않음')
    }

    out.final = await annots()
  } catch (e) {
    out.errors.push('THROWN: ' + String((e && e.stack) || e))
  }

  out.ok = out.errors.length === 0
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2), 'utf8')
  app.exit(out.ok ? 0 : 1)
})
