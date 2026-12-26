import { useEffect, useId, useRef, useState } from 'react'
import { ChartNoAxesCombined } from 'lucide-react'
import type { GameState } from '../domain'
import { periodLabels } from './navigation'

export function Sparkline({ values, color }: { values: number[]; color: string }) {
  const id = useId()
  const minimum = Math.min(...values),
    spread = Math.max(...values) - minimum || 1
  const points = values.map((value, index) =>
    [
      1 + (index * 94) / Math.max(1, values.length - 1),
      25 - ((value - minimum) * 21) / spread,
    ].join(','),
  )
  return (
    <svg className="spark" viewBox="0 0 96 30" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={'1,30 ' + points.join(' ') + ' 95,30'} fill={'url(#' + id + ')'} />
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function PerformanceChart({ state }: { state: GameState }) {
  const [period, setPeriod] = useState<'month' | 'quarter' | 'year'>(
    state.scenario.timeUnit === 'quarter' ? 'quarter' : 'month',
  )
  const id = useId().replace(/:/g, '')
  const [focus, setFocus] = useState<number | null>(null)
  const panel = useRef<HTMLElement>(null)
  const [width, setWidth] = useState(605)
  useEffect(() => {
    if (!panel.current) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width)
    })
    observer.observe(panel.current)
    return () => observer.disconnect()
  }, [])
  const grouped = new Map<
    string,
    { label: string; year: number; revenue: number; profit: number }
  >()
  state.reports
    .filter((report) => report.turn > 0)
    .forEach((report) => {
      const date = new Date(report.date + 'T00:00:00Z')
      date.setUTCDate(date.getUTCDate() - 1)
      const month = date.getUTCMonth() + 1,
        year = date.getUTCFullYear()
      const key =
        period === 'year'
          ? String(year)
          : period === 'quarter'
            ? year + ' Q' + Math.ceil(month / 3)
            : date.toISOString().slice(0, 7)
      const label =
        period === 'year'
          ? String(year) + '년'
          : period === 'quarter'
            ? String(year).slice(-2) + '년 ' + Math.ceil(month / 3) + 'Q'
            : month + '월'
      const row = grouped.get(key) || { label, year, revenue: 0, profit: 0 }
      grouped.set(key, {
        ...row,
        revenue: row.revenue + report.metrics.revenue,
        profit: row.profit + report.metrics.operatingProfit,
      })
    })
  const points = [...grouped.values()].slice(-8)
  const unit =
    Math.max(...points.flatMap((row) => [Math.abs(row.revenue), Math.abs(row.profit)]), 0) >=
    1000000
      ? 1000000
      : 1
  const maxValue = Math.max(1, ...points.flatMap((row) => [row.revenue / unit, row.profit / unit]))
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxValue / 3)))
  const step = Math.ceil(maxValue / 3 / magnitude) * magnitude
  const low = Math.min(
    0,
    Math.floor(Math.min(...points.map((row) => Math.min(row.profit, row.revenue) / unit)) / step) *
      step,
  )
  const high = step * 3
  const left = 44
  const right = width - (period === 'month' ? 18 : 29)
  const x = points.map((_, index) =>
    points.length === 1
      ? (left + right) / 2
      : left + (index * (right - left)) / (points.length - 1),
  )
  const labelStep = Math.max(
    1,
    Math.ceil(((points.length - 1) * (period === 'month' ? 32 : 60)) / Math.max(1, right - left)),
  )
  const zeroY = 17 + (high / (high - low)) * 132
  const ticks = Array.from({ length: 5 }, (_, index) => high - ((high - low) * index) / 4)
  const series = (['revenue', 'profit'] as const).map((key) => {
    const y = points.map((row) => 17 + ((high - row[key] / unit) / (high - low)) * 132)
    const path = y.reduce(
      (path, value, index) =>
        index === 0
          ? 'M ' + x[0] + ' ' + value
          : path +
            ' C ' +
            (x[index - 1] + x[index]) / 2 +
            ' ' +
            y[index - 1] +
            ' ' +
            (x[index - 1] + x[index]) / 2 +
            ' ' +
            value +
            ' ' +
            x[index] +
            ' ' +
            value,
      '',
    )
    return { key, y, path }
  })
  const units = state.scenario.currency === 'KRW' ? '원' : state.scenario.currency
  return (
    <section className="panel performance" ref={panel}>
      <div className="panel-heading">
        <h3>재무 성과 추이</h3>
        <div className="segmented" role="group" aria-label="차트 기간">
          {(['month', 'quarter', 'year'] as const).map((p, index) => (
            <button
              key={p}
              onClick={() => {
                setPeriod(p)
                setFocus(null)
              }}
              disabled={p === 'month' && state.scenario.timeUnit === 'quarter'}
              title={
                p === 'month' && state.scenario.timeUnit === 'quarter'
                  ? '분기 결산 시나리오입니다.'
                  : undefined
              }
              aria-pressed={p === period}
            >
              {['월별', '분기별', '연도별'][index]}
            </button>
          ))}
        </div>
      </div>
      <div className="chart-meta">
        <span className="legend">
          <i className="dot lilac" />
          매출 <i className="dot mint" />
          영업이익
        </span>
        <span title="각 턴의 실적은 결산 기간의 마지막 날이 속한 월·분기·연도에 집계합니다.">
          단위 · {unit === 1000000 ? '백만 ' : ''}
          {units}
        </span>
      </div>
      {points.length === 0 ? (
        <div className="empty chart-empty">
          <ChartNoAxesCombined size={25} />
          <p>첫 {periodLabels[state.scenario.timeUnit]} 결산 후 추이가 표시됩니다.</p>
        </div>
      ) : (
        <div className="chart-wrap">
          <svg
            viewBox={'0 0 ' + width + ' 178'}
            role="group"
            aria-label="기간별 매출 및 영업이익 차트"
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse') setFocus(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setFocus(null)
            }}
          >
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a797ff" stopOpacity=".22" />
                <stop offset="100%" stopColor="#a797ff" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((value, index) => (
              <g key={index}>
                <line
                  x1={left}
                  x2={right}
                  y1={17 + index * 33}
                  y2={17 + index * 33}
                  stroke="var(--line)"
                  strokeDasharray="3 5"
                />
                <text x="31" y={20 + index * 33} textAnchor="end">
                  {Number(value.toFixed(1)).toLocaleString('ko-KR', {
                    notation: 'compact',
                    maximumFractionDigits: 1,
                  })}
                </text>
              </g>
            ))}
            {focus !== null && points[focus] && (
              <line
                x1={x[focus]}
                x2={x[focus]}
                y1={10}
                y2={154}
                stroke="var(--muted)"
                strokeDasharray="4 4"
              />
            )}
            {series.map(({ key, y, path }, index) => (
              <g key={key}>
                {index === 0 && (
                  <path
                    d={
                      path +
                      ' L ' +
                      x[x.length - 1] +
                      ' ' +
                      zeroY +
                      ' L ' +
                      x[0] +
                      ' ' +
                      zeroY +
                      ' Z'
                    }
                    fill={'url(#' + id + ')'}
                  />
                )}
                <path
                  d={path}
                  stroke={index === 0 ? 'var(--chart-purple)' : 'var(--green)'}
                  fill="none"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                {points.map((row, i) => (
                  <circle
                    key={row.label + i}
                    cx={x[i]}
                    cy={y[i]}
                    r={i === focus ? 5 : i === points.length - 1 ? 4 : 2.6}
                    stroke={i === focus || i === points.length - 1 ? 'var(--panel)' : 'none'}
                    strokeWidth="1.5"
                    fill={index === 0 ? 'var(--chart-purple)' : 'var(--green)'}
                  />
                ))}
              </g>
            ))}
            {points.map((row, i) => {
              const start = i === 0 ? left - 12 : (x[i - 1] + x[i]) / 2
              const end = i === points.length - 1 ? right + 12 : (x[i] + x[i + 1]) / 2
              return (
                <g key={i}>
                  {(i === points.length - 1 ||
                    (i % labelStep === 0 && points.length - 1 - i >= labelStep)) && (
                    <text x={x[i]} y="173" textAnchor="middle">
                      {row.label}
                    </text>
                  )}
                  <rect
                    role="img"
                    x={start}
                    width={end - start}
                    y="2"
                    height="155"
                    fill="transparent"
                    tabIndex={0}
                    onFocus={() => setFocus(i)}
                    onBlur={() => setFocus(null)}
                    onPointerEnter={() => setFocus(i)}
                    onPointerDown={() => setFocus(i)}
                    aria-label={
                      row.label +
                      ' 매출 ' +
                      row.revenue.toLocaleString() +
                      ' ' +
                      units +
                      ' 영업이익 ' +
                      row.profit.toLocaleString() +
                      ' ' +
                      units
                    }
                  />
                </g>
              )
            })}
          </svg>
          {focus !== null && points[focus] && (
            <div
              className="chart-tooltip"
              style={{
                left: Math.max(
                  0,
                  Math.min(width - 204, x[focus] > width / 2 ? x[focus] - 218 : x[focus] + 14),
                ),
              }}
            >
              <b>
                {period === 'month' && points[focus].year + '년 '}
                {points[focus].label}
              </b>
              <span>
                매출{' '}
                <strong>
                  {points[focus].revenue.toLocaleString('ko-KR')} {units}
                </strong>
              </span>
              <span>
                영업이익{' '}
                <strong>
                  {points[focus].profit.toLocaleString('ko-KR')} {units}
                </strong>
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
