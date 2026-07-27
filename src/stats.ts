import type { Entry, Profile } from './types'

const DAY_MS = 86400000

/** 日期字符串一律按 UTC 解析，避免时区把 7-27 读成 7-26 */
export const dateToMs = (date: string) => Date.parse(`${date}T00:00:00Z`)

export const msToDate = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** 本地意义上的"今天"，用作表单默认值 */
export function todayLocal(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const formatMonthDay = (date: string) => {
  const ms = dateToMs(date)
  const d = new Date(ms)
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`
}

export const formatFullDate = (date: string) => {
  const d = new Date(dateToMs(date))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

/**
 * 至少一位小数，最多两位——秤显示 71.55 就照实显示 71.55，
 * 但常见的 70 不会写成 70.00。固定至少一位是为了数字宽度别来回跳。
 */
const trim2 = (kg: number) => {
  const s = kg.toFixed(2)
  return s.endsWith('0') ? s.slice(0, -1) : s
}

export const fmtWeight = (kg: number) => trim2(kg)

export const fmtSigned = (delta: number) => `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${trim2(Math.abs(delta))}`

export interface BmiResult {
  value: number
  label: string
}

/** 中国成人 BMI 分级 */
export function computeBmi(weightKg: number, heightCm: number): BmiResult {
  const m = heightCm / 100
  const value = weightKg / (m * m)
  const label = value < 18.5 ? '偏瘦' : value < 24 ? '正常' : value < 28 ? '超重' : '肥胖'
  return { value, label }
}

/**
 * 找出最新记录之前 `days` 天的对照点：取日期不晚于 (最新日期 - days) 的最后一条。
 * 没有足够久远的记录就返回 null，宁可显示"—"也不拿一个近点冒充。
 */
export function changeOverDays(entries: Entry[], days: number): number | null {
  if (entries.length < 2) return null

  const latest = entries[entries.length - 1]
  const cutoff = dateToMs(latest.date) - days * DAY_MS

  let baseline: Entry | null = null
  for (const entry of entries) {
    if (dateToMs(entry.date) <= cutoff) baseline = entry
    else break
  }

  return baseline ? latest.weight - baseline.weight : null
}

export interface Summary {
  latest: Entry | null
  previous: Entry | null
  /** 相对上一次称重的变化 */
  lastDelta: number | null
  bmi: BmiResult | null
  /** 当前体重 − 目标体重 */
  toTarget: number | null
  change7: number | null
  change30: number | null
  min: number | null
  max: number | null
}

export function summarize(entries: Entry[], profile: Profile): Summary {
  const latest = entries.length ? entries[entries.length - 1] : null
  const previous = entries.length > 1 ? entries[entries.length - 2] : null

  const weights = entries.map((e) => e.weight)

  return {
    latest,
    previous,
    lastDelta: latest && previous ? latest.weight - previous.weight : null,
    bmi: latest && profile.heightCm ? computeBmi(latest.weight, profile.heightCm) : null,
    toTarget: latest && profile.targetWeight != null ? latest.weight - profile.targetWeight : null,
    change7: changeOverDays(entries, 7),
    change30: changeOverDays(entries, 30),
    min: weights.length ? Math.min(...weights) : null,
    max: weights.length ? Math.max(...weights) : null,
  }
}

/**
 * 一个变化量是否在朝目标靠近。没设目标就无所谓好坏，返回 false（用中性色）。
 */
export function isTowardTarget(delta: number | null, toTarget: number | null): boolean {
  if (delta == null || toTarget == null || delta === 0) return false
  // toTarget > 0 说明当前比目标重，需要往下走
  return toTarget > 0 ? delta < 0 : delta > 0
}

export interface ChartPoint {
  id: string
  date: string
  weight: number
  /** 当天一共称了几次 */
  sameDayCount: number
}

/**
 * 同一天称多次时，图上只画当天最后一次——两个点挤在同一个横坐标上既看不清也点不中。
 * 每条记录本身都还在历史列表里，一条不少。
 */
export function dailyPoints(entries: Entry[]): ChartPoint[] {
  const byDate = new Map<string, ChartPoint>()

  // entries 已按 date 升序、同日按录入时间升序，所以后写入的就是当天最新的
  for (const entry of entries) {
    const seen = byDate.get(entry.date)
    byDate.set(entry.date, {
      id: entry.id,
      date: entry.date,
      weight: entry.weight,
      sameDayCount: (seen?.sameDayCount ?? 0) + 1,
    })
  }

  return [...byDate.values()]
}

export function filterByRange(entries: Entry[], days: number | null): Entry[] {
  if (days == null || entries.length === 0) return entries
  const cutoff = dateToMs(entries[entries.length - 1].date) - days * DAY_MS
  return entries.filter((e) => dateToMs(e.date) >= cutoff)
}
