import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ChartPoint } from './stats'
import { dateToMs, fmtWeight, formatFullDate, formatMonthDay } from './stats'

const MARGIN = { top: 20, right: 18, bottom: 26, left: 40 }
const HEIGHT = 232

interface Props {
  entries: ChartPoint[]
  target: number | null
}

/** 挑一个人眼舒服的刻度步长（1 / 2 / 2.5 / 5 × 10^n） */
function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min || 1
  const magnitude = 10 ** Math.floor(Math.log10(span / count))
  const normalized = span / count / magnitude
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10) * magnitude

  const ticks: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) {
    ticks.push(Math.round(v * 1000) / 1000)
  }
  return ticks
}

/**
 * 单调三次插值（Fritsch–Carlson）转成 SVG 贝塞尔路径。
 * 用单调版而不是 Catmull-Rom：曲线不会冲过相邻两点的取值区间，
 * 也就是说图上任何一处都不会画出比实际记录更低或更高的体重。
 */
function smoothPath(pts: { x: number; y: number }[]): string {
  const n = pts.length
  if (n === 0) return ''
  if (n === 1) return `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`

  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x
    slope[i] = dx[i] === 0 ? 0 : (pts[i + 1].y - pts[i].y) / dx[i]
  }

  const m: number[] = new Array(n)
  m[0] = slope[0]
  m[n - 1] = slope[n - 2]
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) {
      m[i] = 0 // 拐点处压平，避免过冲
    } else {
      const w1 = 2 * dx[i] + dx[i - 1]
      const w2 = dx[i] + 2 * dx[i - 1]
      m[i] = (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i])
    }
  }

  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`
  for (let i = 0; i < n - 1; i++) {
    const t = dx[i] / 3
    const c1x = pts[i].x + t
    const c1y = pts[i].y + m[i] * t
    const c2x = pts[i + 1].x - t
    const c2y = pts[i + 1].y - m[i + 1] * t
    d += ` C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${pts[i + 1].x.toFixed(2)},${pts[i + 1].y.toFixed(2)}`
  }
  return d
}

export default function Chart({ entries, target }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    setWidth(el.getBoundingClientRect().width)
    return () => observer.disconnect()
  }, [])

  // 数据变了以后旧的高亮下标可能越界
  useEffect(() => setActive(null), [entries])

  const geom = useMemo(() => {
    if (!width || entries.length === 0) return null

    const plotWidth = width - MARGIN.left - MARGIN.right
    const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom
    if (plotWidth <= 0) return null

    const times = entries.map((e) => dateToMs(e.date))
    const minTime = times[0]
    const maxTime = times[times.length - 1]

    const values = entries.map((e) => e.weight)
    let lo = Math.min(...values)
    let hi = Math.max(...values)
    if (target != null) {
      lo = Math.min(lo, target)
      hi = Math.max(hi, target)
    }
    const pad = Math.max((hi - lo) * 0.12, 0.5)
    lo -= pad
    hi += pad

    // 只有一个点、或所有点同一天时，把点放在画布中间
    const scaleX = (ms: number) =>
      maxTime === minTime
        ? MARGIN.left + plotWidth / 2
        : MARGIN.left + ((ms - minTime) / (maxTime - minTime)) * plotWidth
    const scaleY = (kg: number) => MARGIN.top + (1 - (kg - lo) / (hi - lo)) * plotHeight

    const points = entries.map((entry, i) => ({ entry, x: scaleX(times[i]), y: scaleY(entry.weight) }))

    return {
      plotWidth,
      plotHeight,
      points,
      scaleY,
      yTicks: niceTicks(lo, hi, 6),
      bottom: MARGIN.top + plotHeight,
      right: MARGIN.left + plotWidth,
    }
  }, [width, entries, target])

  const pickNearest = useCallback(
    (clientX: number) => {
      if (!geom) return
      const rect = wrapRef.current?.getBoundingClientRect()
      if (!rect) return
      const x = clientX - rect.left

      let best = 0
      let bestDist = Infinity
      geom.points.forEach((p, i) => {
        const dist = Math.abs(p.x - x)
        if (dist < bestDist) {
          bestDist = dist
          best = i
        }
      })
      setActive(best)
    },
    [geom],
  )

  const onKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
    if (!geom) return
    const last = geom.points.length - 1
    const current = active ?? last

    if (event.key === 'ArrowLeft') setActive(Math.max(0, current - 1))
    else if (event.key === 'ArrowRight') setActive(Math.min(last, current + 1))
    else if (event.key === 'Home') setActive(0)
    else if (event.key === 'End') setActive(last)
    else if (event.key === 'Escape') setActive(null)
    else return

    event.preventDefault()
  }

  if (entries.length === 0) {
    return (
      <div className="chart-wrap" ref={wrapRef}>
        <p className="empty">这个区间还没有记录</p>
      </div>
    )
  }

  const activePoint = geom && active != null ? geom.points[active] : null

  // 气泡贴着画布边缘时要往回收，但尖角仍要指着数据点，所以把偏移量单独算出来
  const TOOLTIP_HALF = 100
  const tooltipX = activePoint
    ? Math.min(Math.max(activePoint.x, TOOLTIP_HALF), Math.max(width - TOOLTIP_HALF, TOOLTIP_HALF))
    : 0
  const caretDx = activePoint
    ? Math.max(Math.min(activePoint.x - tooltipX, TOOLTIP_HALF - 20), -(TOOLTIP_HALF - 20))
    : 0
  const targetY = geom && target != null ? geom.scaleY(target) : null
  // 目标线贴着顶部时，标签改放到线下方，免得被裁掉
  const targetLabelBelow = targetY != null && targetY < MARGIN.top + 14

  const linePath = geom ? smoothPath(geom.points) : ''
  const areaPath =
    geom && geom.points.length > 1
      ? `${linePath} L${geom.points[geom.points.length - 1].x.toFixed(2)},${geom.bottom} L${geom.points[0].x.toFixed(2)},${geom.bottom} Z`
      : ''

  // 每条记录都画点；点密的时候只缩小，不省略
  const dense = geom ? geom.points.length > 20 : false

  const xTickIndexes = geom
    ? geom.points.length === 1
      ? [0]
      : width >= 320 && geom.points.length > 2
        ? [0, Math.floor((geom.points.length - 1) / 2), geom.points.length - 1]
        : [0, geom.points.length - 1]
    : []

  return (
    <div className="chart-wrap" ref={wrapRef}>
      {geom && (
        <svg
          width={width}
          height={HEIGHT}
          tabIndex={0}
          role="img"
          aria-label={`体重走势折线图，${entries.length} 天的数据，从 ${formatFullDate(entries[0].date)} 到 ${formatFullDate(entries[entries.length - 1].date)}。用左右方向键逐天查看，完整记录见下方历史记录。`}
          onPointerMove={(e) => pickNearest(e.clientX)}
          onPointerDown={(e) => pickNearest(e.clientX)}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={onKeyDown}
        >
          <defs>
            <linearGradient id="weight-area-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.34} />
              <stop offset="55%" stopColor="var(--series-1)" stopOpacity={0.12} />
              <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
            </linearGradient>
          </defs>

          {/* 网格线与纵轴刻度 */}
          {geom.yTicks.map((tick) => {
            const y = geom.scaleY(tick)
            return (
              <g key={tick}>
                <line x1={MARGIN.left} x2={geom.right} y1={y} y2={y} stroke="var(--gridline)" strokeWidth={1} />
                <text className="tick-text" x={MARGIN.left - 7} y={y} textAnchor="end" dominantBaseline="middle">
                  {tick.toFixed(tick % 1 === 0 ? 0 : 1)}
                </text>
              </g>
            )
          })}

          {/* 横轴基线 */}
          <line
            x1={MARGIN.left}
            x2={geom.right}
            y1={geom.bottom}
            y2={geom.bottom}
            stroke="var(--axis)"
            strokeWidth={1}
          />

          {/* 目标参考线 */}
          {targetY != null && (
            <g>
              <line
                x1={MARGIN.left}
                x2={geom.right}
                y1={targetY}
                y2={targetY}
                stroke="var(--series-2)"
                strokeWidth={2}
                strokeLinecap="round"
              />
              <text
                className="ref-label"
                x={geom.right}
                y={targetY + (targetLabelBelow ? 14 : -7)}
                textAnchor="end"
              >
                目标 {fmtWeight(target as number)}
              </text>
            </g>
          )}

          {/* 渐变面积 + 平滑曲线 */}
          {areaPath && <path d={areaPath} fill="url(#weight-area-fill)" />}
          <path
            d={linePath}
            fill="none"
            stroke="var(--series-1)"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* 数据点：每条记录都画，密的时候画小一点 */}
          {geom.points.map((p, i) => {
            const isEnd = i === geom.points.length - 1
            return (
              <circle
                key={p.entry.id}
                cx={p.x}
                cy={p.y}
                r={isEnd ? 4.5 : dense ? 2.6 : 3.6}
                fill="var(--series-1)"
                stroke="var(--surface-1)"
                strokeWidth={dense && !isEnd ? 1.2 : 2}
              />
            )
          })}

          {/* 十字准星 */}
          {activePoint && (
            <g>
              <line
                x1={activePoint.x}
                x2={activePoint.x}
                y1={MARGIN.top}
                y2={geom.bottom}
                stroke="var(--axis)"
                strokeWidth={1}
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r={5}
                fill="var(--series-1)"
                stroke="var(--surface-1)"
                strokeWidth={2}
              />
            </g>
          )}

          {/* 横轴日期 */}
          {xTickIndexes.map((i) => {
            const p = geom.points[i]
            const anchor = i === 0 ? 'start' : i === geom.points.length - 1 ? 'end' : 'middle'
            const x = i === 0 ? MARGIN.left : i === geom.points.length - 1 ? geom.right : p.x
            return (
              <text key={p.entry.id} className="tick-text" x={x} y={geom.bottom + 16} textAnchor={anchor}>
                {formatMonthDay(p.entry.date)}
              </text>
            )
          })}
        </svg>
      )}

      {activePoint && geom && (
        <div
          // 数据点靠近顶部时，气泡翻到点的下方，否则会溢出卡片盖住标题
          className={`tooltip${activePoint.y < 68 ? ' below' : ''}`}
          style={
            {
              left: tooltipX,
              top: activePoint.y + (activePoint.y < 68 ? 16 : -16),
              '--caret-dx': `${caretDx.toFixed(1)}px`,
            } as React.CSSProperties
          }
        >
          <span className="tooltip-badge">{activePoint.entry.date.slice(8, 10)}</span>
          <span className="tooltip-body">
            <span className="tooltip-value">{fmtWeight(activePoint.entry.weight)} kg</span>
            <span className="tooltip-label">
              {formatFullDate(activePoint.entry.date)}
              {activePoint.entry.sameDayCount > 1 && ` · 当天 ${activePoint.entry.sameDayCount} 次`}
            </span>
          </span>
        </div>
      )}
    </div>
  )
}
