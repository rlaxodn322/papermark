import { useEffect, useState } from 'react'
import { DEFAULT_SCAN, scanToDoc, type Landing } from '../scan/scan'
import { useStore } from '../store'
import { Modal } from './Modal'

const MODES: { v: ScanOptions['mode']; label: string }[] = [
  { v: 'gray', label: '회색조 (권장)' },
  { v: 'color', label: '컬러' },
  { v: 'bw', label: '흑백' },
]

const SOURCES: { v: ScanOptions['source']; label: string }[] = [
  { v: 'adf', label: '자동급지 (여러 장)' },
  { v: 'duplex', label: '자동급지 · 양면' },
  { v: 'flatbed', label: '평판 (1장)' },
]

const DPIS = [150, 200, 300, 400, 600]

export function ScanDialog() {
  const setDialog = useStore((s) => s.setDialog)
  const doc = useStore((s) => s.doc)

  const [devices, setDevices] = useState<ScanDevice[] | null>(null)
  const [opts, setOpts] = useState<ScanOptions>(DEFAULT_SCAN)
  const [to, setTo] = useState<Landing>('new')
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)

  // 장치 목록과 지난 설정을 함께 불러온다
  useEffect(() => {
    const b = window.papermark
    if (!b) {
      setDevices([])
      setError('이 기능은 설치본(Electron)에서만 동작합니다.')
      return
    }
    let alive = true
    Promise.all([b.scanDevices(), b.getSettings()]).then(([res, cfg]) => {
      if (!alive) return
      setDevices(res.devices)
      if (!res.ok && res.error) setError(res.error)
      setOpts((o) => ({
        deviceId: cfg.scanDeviceId ?? res.devices[0]?.id ?? o.deviceId,
        dpi: cfg.scanDpi ?? o.dpi,
        mode: cfg.scanMode ?? o.mode,
        source: cfg.scanSource ?? o.source,
      }))
      // 지난번 장치가 사라졌으면 첫 번째로 되돌린다
      if (res.devices.length) {
        setOpts((o) => (res.devices.some((d) => d.id === o.deviceId) ? o : { ...o, deviceId: res.devices[0].id }))
      }
    })
    return () => {
      alive = false
    }
  }, [])

  const start = async () => {
    if (!opts.deviceId) return
    setError(null)
    setRunning(true)
    window.papermark?.setSettings({
      scanDeviceId: opts.deviceId,
      scanDpi: opts.dpi,
      scanMode: opts.mode,
      scanSource: opts.source,
    })
    const err = await scanToDoc(opts, to)
    setRunning(false)
    if (err) setError(err)
    else setDialog(null)
  }

  const none = devices !== null && devices.length === 0

  return (
    <Modal
      title="스캔"
      onClose={() => !running && setDialog(null)}
      footer={
        <>
          {error && (
            <button type="button" className="pm-btn" onClick={() => setDialog('watch')}>
              스캔 폴더에서 받기로 전환
            </button>
          )}
          <span className="pm-spacer" />
          <button type="button" className="pm-btn" onClick={() => setDialog(null)} disabled={running}>
            취소
          </button>
          <button
            type="button"
            className="pm-btn pm-btn-primary"
            onClick={start}
            disabled={running || none || !opts.deviceId}
          >
            {running ? '스캔 중…' : '스캔 시작'}
          </button>
        </>
      }
    >
      {devices === null && <p className="pm-modal-note">스캐너를 찾는 중…</p>}

      {none && (
        <div className="pm-modal-warn">
          <b>이 PC 에 등록된 스캐너가 없습니다.</b>
          <p>
            복합기를 스캐너로 쓰려면 Windows <b>설정 → Bluetooth 및 장치 → 프린터 및 스캐너</b> 에서 장치를
            추가하거나 제조사 스캔 드라이버를 설치해야 합니다.
          </p>
          <p>
            지금 바로 쓰시려면 <b>스캔 폴더에서 받기</b> 를 쓰세요. 복합기에서 공유 폴더로 보낸 파일을
            자동으로 열어 줍니다.
          </p>
          <button type="button" className="pm-btn pm-btn-primary" onClick={() => setDialog('watch')}>
            스캔 폴더에서 받기
          </button>
        </div>
      )}

      {devices !== null && devices.length > 0 && (
        <div className="pm-form">
          <label className="pm-form-row">
            <span>스캐너</span>
            <select
              value={opts.deviceId}
              onChange={(e) => setOpts({ ...opts, deviceId: e.target.value })}
              disabled={running}
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>

          <label className="pm-form-row">
            <span>해상도</span>
            <select
              value={opts.dpi}
              onChange={(e) => setOpts({ ...opts, dpi: Number(e.target.value) })}
              disabled={running}
            >
              {DPIS.map((d) => (
                <option key={d} value={d}>
                  {d} dpi{d === 200 ? ' (권장)' : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="pm-form-row">
            <span>색상</span>
            <select
              value={opts.mode}
              onChange={(e) => setOpts({ ...opts, mode: e.target.value as ScanOptions['mode'] })}
              disabled={running}
            >
              {MODES.map((m) => (
                <option key={m.v} value={m.v}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <label className="pm-form-row">
            <span>급지</span>
            <select
              value={opts.source}
              onChange={(e) => setOpts({ ...opts, source: e.target.value as ScanOptions['source'] })}
              disabled={running}
            >
              {SOURCES.map((s) => (
                <option key={s.v} value={s.v}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          <label className="pm-form-row">
            <span>결과</span>
            <select value={to} onChange={(e) => setTo(e.target.value as Landing)} disabled={running || !doc}>
              <option value="new">새 문서로 열기</option>
              <option value="append">현재 문서 뒤에 붙이기</option>
            </select>
          </label>

          <p className="pm-modal-note">
            자동급지는 원고가 떨어질 때까지 계속 스캔합니다. 200dpi 회색조면 장당 200KB 안팎입니다.
          </p>
        </div>
      )}

      {error && <div className="pm-modal-error">{error}</div>}
    </Modal>
  )
}
