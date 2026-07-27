import { useState } from 'react'
import type { Entry } from './types'

interface Props {
  entry: Entry
  busy: boolean
  error: string | null
  onSave: (date: string, weight: number) => void
  onDelete: () => void
  onClose: () => void
}

export default function EditSheet({ entry, busy, error, onSave, onDelete, onClose }: Props) {
  const [date, setDate] = useState(entry.date)
  const [weight, setWeight] = useState(String(entry.weight))
  // 删除是不可逆的，用二段式确认代替浏览器弹窗
  const [confirming, setConfirming] = useState(false)

  const parsedWeight = Number(weight)
  const canSave = date !== '' && Number.isFinite(parsedWeight) && parsedWeight > 0

  return (
    <div className="sheet-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="修改记录">
        <h2>修改记录</h2>
        <p className="sheet-hint">改完保存，或者直接删掉这条。</p>

        <form
          className="sheet-fields"
          onSubmit={(e) => {
            e.preventDefault()
            if (canSave) onSave(date, parsedWeight)
          }}
        >
          <div className="field">
            <label htmlFor="edit-date">日期</label>
            <input id="edit-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>

          <div className="field">
            <label htmlFor="edit-weight">体重（kg）</label>
            <input
              id="edit-weight"
              type="number"
              inputMode="decimal"
              step="any"
              min="20"
              max="400"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              required
            />
          </div>

          {error && <p className="error">{error}</p>}

          <div className="sheet-actions">
            <button
              type="button"
              className="btn danger"
              onClick={() => (confirming ? onDelete() : setConfirming(true))}
              disabled={busy}
            >
              {confirming ? '确认删除' : '删除'}
            </button>
            <button type="submit" className="btn" disabled={busy || !canSave}>
              {busy ? '保存中…' : '保存'}
            </button>
          </div>
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>
            取消
          </button>
        </form>
      </div>
    </div>
  )
}
