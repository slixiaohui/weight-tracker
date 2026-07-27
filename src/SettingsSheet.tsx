import { useState } from 'react'
import type { Profile } from './types'
import { fmtWeight } from './stats'

interface Props {
  profile: Profile
  /** 已有记录时当前体重是推算出来的，只读展示；没有记录时让用户填，作为第一条记录 */
  latestWeight: number | null
  busy: boolean
  error: string | null
  onSave: (heightCm: number | null, targetWeight: number | null, initialWeight: number | null) => void
  onClose: () => void
}

const toNumber = (value: string): number | null => {
  const trimmed = value.trim()
  if (!trimmed) return null
  const n = Number(trimmed)
  return Number.isFinite(n) && n > 0 ? n : null
}

export default function SettingsSheet({ profile, latestWeight, busy, error, onSave, onClose }: Props) {
  const [height, setHeight] = useState(profile.heightCm != null ? String(profile.heightCm) : '')
  const [target, setTarget] = useState(profile.targetWeight != null ? String(profile.targetWeight) : '')
  const [current, setCurrent] = useState('')

  const hasEntries = latestWeight != null

  return (
    <div className="sheet-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="个人基础信息">
        <h2>个人基础信息</h2>
        <p className="sheet-hint">身高用于计算 BMI，目标体重会画在折线图上。</p>

        <form
          className="sheet-fields"
          onSubmit={(e) => {
            e.preventDefault()
            onSave(toNumber(height), toNumber(target), hasEntries ? null : toNumber(current))
          }}
        >
          <div className="field">
            <label htmlFor="height">身高（cm）</label>
            <input
              id="height"
              type="number"
              inputMode="decimal"
              step="any"
              min="50"
              max="250"
              placeholder="例如 170"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="current">当前体重（kg）</label>
            {hasEntries ? (
              <input id="current" type="text" value={`${fmtWeight(latestWeight)}（取自最新一条记录）`} disabled />
            ) : (
              <input
                id="current"
                type="number"
                inputMode="decimal"
                step="any"
                min="20"
                max="400"
                placeholder="会存成今天的第一条记录"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            )}
          </div>

          <div className="field">
            <label htmlFor="target">目标体重（kg）</label>
            <input
              id="target"
              type="number"
              inputMode="decimal"
              step="any"
              min="20"
              max="400"
              placeholder="例如 65"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </div>

          {error && <p className="error">{error}</p>}

          <div className="sheet-actions">
            <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button type="submit" className="btn" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
