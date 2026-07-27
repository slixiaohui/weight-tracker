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
  const targetY = geom && target != null ? geom.scaleY(target) : null
  // 目标线贴着顶部时，标签改放到线下方，免得被裁掉
  const targetLabelBelow = targetY != null && targetY < MARGIN.top + 14

  const linePath = geom
    ? geom.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
    : ''
  const areaPath =
    geom && geom.points.length > 1
      ? `${linePath} L${geom.points[geom.points.length - 1].x.toFixed(2)},${geom.bottom} L${geom.points[0].x.toFixed(2)},${geom.bottom} Z`
      : ''

  // 点太密时不画中间的圆点，只留端点，否则连成一坨
  const showDots = geom ? geom.points.length <= 20 : false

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

          {/* 面积淡色铺底 + 折线 */}
          {areaPath && <path d={areaPath} fill="var(--series-1)" opacity={0.1} />}
          <path
            d={linePath}
            fill="none"
            stroke="var(--series-1)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* 数据点：端点始终画，中间点稀疏时才画 */}
          {geom.points.map((p, i) => {
            const isEnd = i === geom.points.length - 1
            if (!showDots && !isEnd) return null
            return (
              <circle
                key={p.entry.id}
                cx={p.x}
                cy={p.y}
                r={isEnd ? 4.5 : 4}
                fill="var(--series-1)"
                stroke="var(--surface-1)"
                strokeWidth={2}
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
          className={`tooltip${activePoint.y < 62 ? ' below' : ''}`}
          style={{
            left: Math.min(Math.max(activePoint.x, 52), width - 52),
            top: activePoint.y + (activePoint.y < 62 ? 14 : -14),
          }}
        >
          <div className="tooltip-value">
            <span className="tooltip-key" />
            {fmtWeight(activePoint.entry.weight)} kg
          </div>
          <div className="tooltip-label">
            {formatFullDate(activePoint.entry.date)}
            {activePoint.entry.sameDayCount > 1 && ` · 当天 ${activePoint.entry.sameDayCount} 次，取最新`}
          </div>
        </div>
      )}
    </div>
  )
}
