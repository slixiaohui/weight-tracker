import { useEffect, useMemo, useState } from 'react'
import Chart from './Chart'
import EditSheet from './EditSheet'
import SettingsSheet from './SettingsSheet'
import { createEntry, deleteEntry, fetchState, saveProfile, updateEntry } from './api'
import {
  dailyPoints,
  filterByRange,
  fmtSigned,
  fmtWeight,
  formatFullDate,
  isTowardTarget,
  summarize,
  todayLocal,
} from './stats'
import type { AppState, Entry } from './types'

const RANGES: { label: string; days: number | null }[] = [
  { label: '30 天', days: 30 },
  { label: '90 天', days: 90 },
  { label: '全部', days: null },
]

const HISTORY_PAGE = 10

export default function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [booting, setBooting] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [rangeDays, setRangeDays] = useState<number | null>(90)
  const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE)

  const [formDate, setFormDate] = useState(todayLocal)
  const [formWeight, setFormWeight] = useState('')

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [editing, setEditing] = useState<Entry | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  // 开机：有存过的口令就直接拉数据，没有或已失效就落到登录页
  useEffect(() => {
    load()
  }, [])

  function load() {
    setBooting(true)
    setLoadError(null)
    fetchState()
      .then(setState)
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : '加载失败'))
      .finally(() => setBooting(false))
  }

  const entries = useMemo(() => state?.entries ?? [], [state])
  const profile = state?.profile ?? { heightCm: null, targetWeight: null }
  const summary = useMemo(() => summarize(entries, profile), [entries, profile])
  const chartPoints = useMemo(() => dailyPoints(filterByRange(entries, rangeDays)), [entries, rangeDays])

  /** 所有写操作走同一条路：统一管 busy / 错误，成功后用服务端返回的全量状态覆盖本地 */
  async function run(action: () => Promise<AppState>, onDone?: () => void) {
    setBusy(true)
    setError(null)
    try {
      setState(await action())
      onDone?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '出错了')
    } finally {
      setBusy(false)
    }
  }

  if (booting) {
    return <div className="gate" />
  }

  if (!state) {
    return (
      <div className="gate">
        <div className="card">
          <h1>体重记录</h1>
          <p className="sheet-hint">{loadError ?? '加载失败'}</p>
          <button className="btn" onClick={load}>
            重试
          </button>
        </div>
      </div>
    )
  }

  const { latest, lastDelta, bmi, toTarget, change7, change30, min, max } = summary
  const historyDesc = [...entries].reverse()
  const shownHistory = historyDesc.slice(0, historyLimit)

  return (
    <div className="app">
      <header className="topbar">
        <h1>体重记录</h1>
        <button className="icon-btn" onClick={() => setSettingsOpen(true)}>
          个人信息
        </button>
      </header>

      {/* 当前体重：整页唯一的主角数字 */}
      <section className="card">
        <div className="hero-label">当前体重</div>
        <div className="hero-row">
          <div className={`hero-value${latest ? '' : ' muted'}`}>
            {latest ? fmtWeight(latest.weight) : '—'}
            {latest && <span className="hero-unit">kg</span>}
          </div>
          {lastDelta != null && (
            <span className={`hero-delta${isTowardTarget(lastDelta, toTarget) ? ' toward' : ''}`}>
              {lastDelta > 0 ? '↑' : lastDelta < 0 ? '↓' : '±'} {fmtWeight(Math.abs(lastDelta))} kg 较上次
            </span>
          )}
        </div>
        <div className="hero-meta">
          {latest ? `最新记录 ${formatFullDate(latest.date)}` : '还没有记录，在下面添加第一条'}
        </div>
      </section>

      <section className="stats">
        <div className="stat">
          <div className="stat-label">BMI</div>
          <div className={`stat-value${bmi ? '' : ' muted'}`}>{bmi ? bmi.value.toFixed(1) : '—'}</div>
          <div className="stat-note">{bmi ? bmi.label : '填了身高才能算'}</div>
        </div>

        <div className="stat">
          <div className="stat-label">距目标</div>
          <div className={`stat-value${toTarget == null ? ' muted' : ''}`}>
            {toTarget == null ? '—' : Math.abs(toTarget) < 0.005 ? '已达成' : `${fmtWeight(Math.abs(toTarget))} kg`}
          </div>
          <div className="stat-note">
            {profile.targetWeight == null
              ? '还没设目标'
              : toTarget == null
                ? `目标 ${fmtWeight(profile.targetWeight)} kg`
                : `目标 ${fmtWeight(profile.targetWeight)} · ${
                    toTarget > 0.005 ? '需减重' : toTarget < -0.005 ? '需增重' : '保持住'
                  }`}
          </div>
        </div>

        <div className="stat">
          <div className="stat-label">近 7 天</div>
          <div className={`stat-value${change7 == null ? ' muted' : ''}`}>
            {change7 == null ? '—' : `${fmtSigned(change7)} kg`}
          </div>
          <div className={`stat-note${isTowardTarget(change7, toTarget) ? ' toward' : ''}`}>
            {change7 == null ? '记录不足 7 天' : '较 7 天前'}
          </div>
        </div>

        <div className="stat">
          <div className="stat-label">近 30 天</div>
          <div className={`stat-value${change30 == null ? ' muted' : ''}`}>
            {change30 == null ? '—' : `${fmtSigned(change30)} kg`}
          </div>
          <div className={`stat-note${isTowardTarget(change30, toTarget) ? ' toward' : ''}`}>
            {change30 == null ? '记录不足 30 天' : '较 30 天前'}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div className="card-title">体重走势（kg）</div>
          <div className="segmented">
            {RANGES.map((range) => (
              <button key={range.label} aria-pressed={rangeDays === range.days} onClick={() => setRangeDays(range.days)}>
                {range.label}
              </button>
            ))}
          </div>
        </div>
        <Chart entries={chartPoints} target={profile.targetWeight} />
      </section>

      <section className="card">
        <div className="card-head">
          <div className="card-title">添加记录</div>
        </div>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault()
            const weight = Number(formWeight)
            if (!Number.isFinite(weight) || weight <= 0) return
            run(
              () => createEntry(formDate, weight),
              () => setFormWeight(''),
            )
          }}
        >
          <div className="field" style={{ flex: '1 1 150px' }}>
            <label htmlFor="new-date">日期</label>
            <input id="new-date" type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} required />
          </div>
          <div className="field" style={{ flex: '1 1 110px' }}>
            <label htmlFor="new-weight">体重（kg）</label>
            <input
              id="new-weight"
              type="number"
              inputMode="decimal"
              step="any"
              min="20"
              max="400"
              placeholder="68.5"
              value={formWeight}
              onChange={(e) => setFormWeight(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn" disabled={busy || !formWeight}>
            {busy ? '保存中…' : '记录'}
          </button>
        </form>
        {error && !editing && !settingsOpen && <p className="error">{error}</p>}
      </section>

      <section className="card">
        <div className="card-head">
          <div className="card-title">历史记录</div>
          <div className="stat-note">
            {entries.length ? `${entries.length} 条 · ${fmtWeight(min as number)}–${fmtWeight(max as number)} kg` : '暂无'}
          </div>
        </div>

        {entries.length === 0 ? (
          <p className="empty">还没有记录</p>
        ) : (
          <>
            <ul className="history">
              {shownHistory.map((entry) => {
                const idx = entries.findIndex((e) => e.id === entry.id)
                const prev = idx > 0 ? entries[idx - 1] : null
                const delta = prev ? entry.weight - prev.weight : null
                return (
                  <li key={entry.id}>
                    <span className="h-date">{formatFullDate(entry.date)}</span>
                    <span className="h-weight">{fmtWeight(entry.weight)}</span>
                    <span className="h-delta">{delta == null ? '首次记录' : `${fmtSigned(delta)} kg`}</span>
                    <span className="h-actions">
                      <button
                        className="icon-btn"
                        onClick={() => {
                          setError(null)
                          setEditing(entry)
                        }}
                      >
                        修改
                      </button>
                    </span>
                  </li>
                )
              })}
            </ul>
            {historyDesc.length > historyLimit && (
              <button className="btn secondary more-btn" onClick={() => setHistoryLimit((n) => n + HISTORY_PAGE)}>
                显示更早的记录
              </button>
            )}
          </>
        )}
      </section>

      {settingsOpen && (
        <SettingsSheet
          profile={profile}
          latestWeight={latest?.weight ?? null}
          busy={busy}
          error={error}
          onClose={() => {
            setError(null)
            setSettingsOpen(false)
          }}
          onSave={(heightCm, targetWeight, initialWeight) =>
            run(
              async () => {
                const next = await saveProfile(heightCm, targetWeight)
                // 首次设置时顺手把当前体重存成今天的第一条记录
                return initialWeight != null ? await createEntry(todayLocal(), initialWeight) : next
              },
              () => setSettingsOpen(false),
            )
          }
        />
      )}

      {editing && (
        <EditSheet
          entry={editing}
          busy={busy}
          error={error}
          onClose={() => {
            setError(null)
            setEditing(null)
          }}
          onSave={(date, weight) =>
            run(
              () => updateEntry(editing.id, date, weight),
              () => setEditing(null),
            )
          }
          onDelete={() =>
            run(
              () => deleteEntry(editing.id),
              () => setEditing(null),
            )
          }
        />
      )}
    </div>
  )
}
