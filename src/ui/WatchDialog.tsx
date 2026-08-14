import { useEffect, useState } from 'react'
import { startWatching, stopWatching } from '../scan/scan'
import { useStore } from '../store'
import { Modal } from './Modal'

export function WatchDialog() {
  const setDialog = useStore((s) => s.setDialog)
  const watch = useStore((s) => s.watch)
  const setWatch = useStore((s) => s.setWatch)
  const [error, setError] = useState<string | null>(null)

  // 지난번에 쓰던 폴더를 기억해 둔다
  useEffect(() => {
    if (watch.dir) return
    window.papermark?.getSettings().then((cfg) => {
      if (cfg.scanFolder) setWatch({ dir: cfg.scanFolder })
    })
  }, [])

  const pick = async () => {
    const dir = await window.papermark?.pickFolder()
    if (!dir) return
    setError(null)
    setWatch({ dir })
    if (watch.on) {
      const err = await startWatching(dir, watch.append) // 새 폴더로 다시 건다
      if (err) setError(err)
    }
  }

  const toggle = async () => {
    setError(null)
    if (watch.on) {
      await stopWatching()
      return
    }
    if (!watch.dir) {
      setError('감시할 폴더를 먼저 선택하세요.')
      return
    }
    const err = await startWatching(watch.dir, watch.append)
    if (err) setError(err)
  }

  return (
    <Modal
      title="스캔 폴더에서 받기"
      onClose={() => setDialog(null)}
      footer={
        <>
          <span className="pm-spacer" />
          <button type="button" className="pm-btn" onClick={() => setDialog(null)}>
            닫기
          </button>
          <button
            type="button"
            className={`pm-btn ${watch.on ? 'pm-btn-danger' : 'pm-btn-primary'}`}
            onClick={toggle}
          >
            {watch.on ? '감시 중지' : '감시 시작'}
          </button>
        </>
      }
    >
      <p className="pm-modal-note">
        복합기에서 <b>스캔 → PC 저장(공유 폴더)</b> 으로 아래 폴더에 보내면, 파일이 다 도착하는 대로
        자동으로 엽니다. 창을 닫아도 감시는 계속됩니다.
      </p>

      <div className="pm-form">
        <div className="pm-form-row">
          <span>감시 폴더</span>
          <div className="pm-path-row">
            <input readOnly value={watch.dir ?? ''} placeholder="폴더를 선택하세요" title={watch.dir ?? ''} />
            <button type="button" className="pm-btn pm-btn-sm" onClick={pick}>
              변경
            </button>
          </div>
        </div>

        <label className="pm-form-row">
          <span>받는 방식</span>
          <select
            value={watch.append ? 'append' : 'new'}
            onChange={(e) => setWatch({ append: e.target.value === 'append' })}
          >
            <option value="new">새 문서로 열기</option>
            {/* 열린 문서가 없을 때 골라도 무방하다 — 그때는 그냥 새 문서로 열린다 */}
            <option value="append">현재 문서 뒤에 붙이기</option>
          </select>
        </label>

        <div className="pm-form-row">
          <span>상태</span>
          <div>
            {watch.on ? (
              <span className="pm-live">
                <i /> 감시 중…
              </span>
            ) : (
              <span className="pm-muted">감시하지 않음</span>
            )}
            {watch.last && <div className="pm-modal-note">마지막으로 받은 파일: {watch.last}</div>}
          </div>
        </div>
      </div>

      <p className="pm-modal-note">
        PDF 뿐 아니라 JPG · PNG 로 저장돼도 자동으로 PDF 로 바꿔 엽니다. 공용 폴더를 감시하면 다른 사람의
        스캔까지 열릴 수 있으니 <b>개인 폴더</b>를 권합니다.
      </p>

      {error && <div className="pm-modal-error">{error}</div>}
    </Modal>
  )
}
