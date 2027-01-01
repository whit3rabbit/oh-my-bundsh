/** Charts as SVG, without a library. Every one also has its data as a table for screen readers. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Json } from '../vendor/types.ts'
import css from './Card.module.css'
import { type Key } from './locales.ts'
import { compact, list, MAX_ROWS, num, shown, str } from './values.ts'

type Row = Record<string, Json>
interface Data { rows: Row[]; x: string; series: string[]; cut: { rows?: number; series?: number } }
type Translate = (key: Key, params?: Record<string, string | number>) => string

/** As many colors as can be told apart, in an order that was checked for color blindness. */
const MAX_SERIES = 8
/** Until the real width is known. */
const WIDTH = 560
const [LEFT, RIGHT, TOP, BOTTOM] = [48, 12, 12, 26]

const color = (index: number): string => `var(--bundsh-genui-${index % MAX_SERIES + 1})`
/** An amount with its unit. The language knows only dollars, as in `@Format(x, "currency")`. */
function unit(format: string, text: string): string {
  if (format === 'percent') return `${text}%`
  if (format === 'currency') return text.startsWith('-') ? `-$${text.slice(1)}` : `$${text}`
  return text
}
const clip = (text: string, length: number): string => text.length > length ? `${text.slice(0, length - 1)}…` : text

function read(props: Record<string, Json>): Data {
  const all = list(props.data).filter((row): row is Row => row !== null && typeof row === 'object' && !Array.isArray(row))
  const rows = all.slice(0, MAX_ROWS)
  const keys = [...new Set(rows.flatMap(row => Object.keys(row)))]
  const x = str(props.x) || (keys.find(key => rows.some(row => typeof row[key] === 'string')) ?? keys[0] ?? '')
  const named = list(props.series).map(str).filter(key => keys.includes(key))
  const series = [...new Set(named.length > 0 ? named : keys.filter(key => key !== x && rows.some(row => num(row[key]) !== undefined)))]
  return {
    rows, x, series: series.slice(0, MAX_SERIES),
    cut: {
      ...(all.length > rows.length ? { rows: all.length - rows.length } : {}),
      ...(series.length > MAX_SERIES ? { series: series.length - MAX_SERIES } : {}),
    },
  }
}

/** Round numbers that cover the range. */
export function ticks(low: number, high: number): number[] {
  if (!(high > low)) return [low, low + 1]
  const rough = (high - low) / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map(factor => factor * power).find(size => size >= rough)!
  const first = Math.floor(low / step)
  const last = Math.ceil(high / step)
  // Multiplied, not added up, so that no rounding error grows.
  return Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toPrecision(12)))
}

interface Tip { x: number; y: number; title: string; lines: { color: string; text: string }[] }

export function Chart({ props, t }: { props: Record<string, Json>; t: Translate }): ReactNode {
  const data = read(props)
  const [tip, setTip] = useState<Tip | null>(null)
  const [table, setTable] = useState(false)
  // Drawn as wide as it is shown. A scaled picture would have text that is too small to read in a narrow column.
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(WIDTH)
  useEffect(() => {
    if (frame.current === null || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => { setWidth(Math.max(Math.round(entry!.contentRect.width), 160)) })
    observer.observe(frame.current)
    return () => { observer.disconnect() }
  }, [])
  const type = str(props.type)
  const format = str(props.format)
  const round = type === 'pie' || type === 'donut'
  const height = Math.min(Math.max(num(props.height) ?? 220, 120), 400)
  if (data.rows.length === 0 || data.series.length === 0) return <div ref={frame} className={css.caption}>{t('chartEmpty')}</div>
  return (
    <div ref={frame} className={css.chart} onPointerLeave={() => { setTip(null) }}>
      {round
        ? <Pie data={data} donut={type === 'donut'} format={format} t={t} />
        : (
            <>
              {data.series.length > 1 && <Legend names={data.series} type={type} />}
              <div className={css.plot}>
                <Plot type={type} data={data} format={format} stacked={props.stacked === true} width={width} height={height} onTip={setTip} t={t} />
                {tip !== null && (
                  <div className={css.tip} style={{ left: `${tip.x / width * 100}%`, top: `${tip.y / height * 100}%`, transform: `translate(${tip.x > width / 2 ? '-100%' : '0'}, -50%)` }}>
                    <strong>{tip.title}</strong>
                    {tip.lines.map((line, index) => <span key={index}><i className={css.key} style={{ background: line.color }} />{line.text}</span>)}
                  </div>
                )}
              </div>
            </>
          )}
      {(data.cut.rows !== undefined || data.cut.series !== undefined) && (
        <div className={css.caption}>
          {data.cut.rows !== undefined && data.cut.series !== undefined
            ? t('cutBoth', { rows: data.cut.rows, series: data.cut.series })
            : data.cut.rows !== undefined ? t('cutRows', { count: data.cut.rows }) : t('cutSeries', { count: data.cut.series ?? 0 })}
        </div>
      )}
      <button type="button" className={`${css.source} ${css.data}`} aria-expanded={table} onClick={() => { setTable(!table) }}>{t(table ? 'hideData' : 'showData')}</button>
      {/* Screen readers always have it. */}
      <div className={table ? css.scroll : css.hidden}>
      <table className={css.table}>
        <thead><tr>{[data.x, ...data.series].map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
        <tbody>{data.rows.map((row, index) => <tr key={index}>{[data.x, ...data.series].map(name => <td key={name}>{shown(row[name])}</td>)}</tr>)}</tbody>
      </table>
      </div>
    </div>
  )
}

/** Color alone does not tell lines or points apart, so they also differ in their dashes and shapes. */
const DASHES = [undefined, '7 4', '2 4', '10 4 2 4']
const dash = (index: number): string | undefined => DASHES[index % DASHES.length]

function Legend({ names, type }: { names: string[]; type: string }): ReactNode {
  const lines = type === 'line' || type === 'area'
  return (
    <div className={css.legend}>
      {names.map((name, index) => (
        <span key={name}>
          {lines || type === 'scatter'
            ? (
                <svg className={css.sign} viewBox="0 0 28 12" width={28} height={12} aria-hidden="true">
                  {lines && <line x1={0} x2={28} y1={6} y2={6} stroke={color(index)} strokeWidth={2} strokeDasharray={dash(index)} />}
                  <path d={shape(index, 14, 6)} fill={color(index)} className={css.dot} />
                </svg>
              )
            : <i className={css.key} style={{ background: color(index) }} />}
          {clip(name, 40)}
        </span>
      ))}
    </div>
  )
}

function Plot({ type, data: { rows, x, series }, format, stacked: wanted, width: total, height, onTip, t }: { type: string; data: Data; format: string; stacked: boolean; width: number; height: number; onTip: (tip: Tip | null) => void; t: Translate }): ReactNode {
  const inner = total - LEFT - RIGHT
  const scatter = type === 'scatter'
  const bars = type !== 'line' && type !== 'area' && !scatter
  const stacked = wanted && (bars || type === 'area') && series.length > 1
  const value = (row: Row, name: string): number | undefined => num(row[name])

  /** Where each part starts and ends: parts below zero are stacked downward. */
  const parts = rows.map((row) => {
    let [up, down] = [0, 0]
    return series.map((name) => {
      const size = value(row, name)
      if (size === undefined) return undefined
      if (!stacked) return [0, size] as const
      if (size < 0) return [down, down += size] as const
      return [up, up += size] as const
    })
  })
  const ends = parts.flat().flatMap(part => part === undefined ? [] : [part[1]])
  // The length of a bar or an area stands for its value, so these start at zero. Lines and points may not.
  const base = bars || type === 'area' ? [0] : []
  const scale = ticks(Math.min(...ends, ...base), Math.max(...ends, ...base))
  const [low, high] = [scale[0]!, scale.at(-1)!]
  const bottom = height - BOTTOM
  const y = (at: number): number => bottom - (at - low) / (high - low || 1) * (bottom - TOP)

  const xs = scatter ? rows.map(row => num(row[x])) : []
  const xScale = scatter && xs.some(at => at !== undefined) ? ticks(Math.min(...xs.filter(at => at !== undefined)), Math.max(...xs.filter(at => at !== undefined))) : undefined
  const band = inner / rows.length
  const middle = (index: number): number => {
    if (xScale === undefined) return LEFT + band * (index + 0.5)
    const [from, to] = [xScale[0]!, xScale.at(-1)!]
    return LEFT + ((xs[index] ?? from) - from) / (to - from || 1) * inner
  }
  const tipOf = (index: number): Tip => ({
    x: middle(index) + (middle(index) > total / 2 ? -10 : 10), y: height / 2, title: clip(`${xScale === undefined ? '' : `${x} `}${shown(rows[index]![x])}`, 60),
    lines: series.flatMap((name, at) => value(rows[index]!, name) === undefined ? [] : [{ color: color(at), text: `${clip(name, 40)}: ${unit(format, shown(rows[index]![name]))}` }]),
  })

  // Names that do not fit beside each other are left out at even distances.
  const every = Math.ceil(rows.length / Math.max(1, Math.floor(inner / Math.min(90, 14 + 7 * Math.max(...rows.map(row => shown(row[x]).length))))))
  const slot = Math.min(24, (band * 0.7 - (stacked ? 0 : 2 * (series.length - 1))) / (stacked ? 1 : series.length))

  return (
    <svg viewBox={`0 0 ${total} ${height}`} role="img"
      aria-label={t(bars ? 'barChartAria' : scatter ? 'scatterChartAria' : type === 'area' ? 'areaChartAria' : 'lineChartAria', { series: clip(series.join(', '), 120), x: clip(x, 60) })}>
      {scale.map(at => (
        <g key={at}>
          <line x1={LEFT} x2={total - RIGHT} y1={y(at)} y2={y(at)} className={at === 0 ? css.axis : css.gridline} />
          <text x={LEFT - 6} y={y(at)} dy="0.32em" textAnchor="end">{unit(format, compact(at))}</text>
        </g>
      ))}
      {xScale !== undefined
        ? xScale.map(at => <text key={at} x={LEFT + (at - xScale[0]!) / (xScale.at(-1)! - xScale[0]!) * inner} y={height - 8} textAnchor="middle">{compact(at)}</text>)
        : rows.map((row, index) => index % every === 0 && <text key={index} x={middle(index)} y={height - 8} textAnchor="middle">{clip(shown(row[x]), 12)}</text>)}
      {bars && parts.map((row, index) => row.map((part, at) => {
        if (part === undefined || part[0] === part[1]) return null
        const width = Math.max(slot, 1)
        const left = stacked ? middle(index) - width / 2 : middle(index) - (series.length * (width + 2) - 2) / 2 + at * (width + 2)
        // Only the outer end of a bar is round. Parts of a stack have a gap between them.
        const last = !stacked || !row.some((other, next) => next > at && other !== undefined && other[1] !== other[0] && other[1] < 0 === part[1] < 0)
        return <path key={`${index} ${at}`} d={bar(left, y(part[0]), y(part[1]), width, last ? 4 : 0, stacked && !last ? 2 : 0)} fill={color(at)} />
      }))}
      {(type === 'line' || type === 'area') && series.map((name, at) => {
        const points = parts.flatMap((row, index) => row[at] === undefined ? [] : [{ x: middle(index), from: y(row[at][0]), to: y(row[at][1]) }])
        const line = points.map(point => `${point.x.toFixed(1)},${point.to.toFixed(1)}`)
        return (
          <g key={name}>
            {type === 'area' && points.length > 0 && <path d={`M${line.join('L')}L${points.toReversed().map(point => `${point.x.toFixed(1)},${point.from.toFixed(1)}`).join('L')}Z`} fill={color(at)} opacity={0.14} />}
            <polyline points={line.join(' ')} fill="none" stroke={color(at)} strokeWidth={2} strokeDasharray={dash(at)} strokeLinejoin="round" />
            {(points.length <= 12 ? points : points.slice(-1)).map(point => <path key={point.x} d={shape(at, point.x, point.to)} fill={color(at)} className={css.dot} />)}
          </g>
        )
      })}
      {scatter && parts.map((row, index) => row.map((part, at) => part !== undefined && <path key={`${index} ${at}`} d={shape(at, middle(index), y(part[1]))} fill={color(at)} className={css.dot} />))}
      {rows.map((_, index) => (
        // Wider than the mark, and as high as the plot, so that it is easy to point at.
        <rect key={index} x={xScale === undefined ? LEFT + band * index : middle(index) - 8} y={TOP} width={xScale === undefined ? band : 16} height={bottom - TOP} className={css.target}
          onPointerEnter={() => { onTip(tipOf(index)) }} onPointerDown={() => { onTip(tipOf(index)) }} />
      ))}
    </svg>
  )
}

/** A bar from `from` to `to`, up or down, with the corners at `to` rounded. */
function bar(left: number, from: number, to: number, width: number, corner: number, gap: number): string {
  const down = to > from
  const end = to + (down ? -gap : gap)
  const size = Math.abs(from - end)
  const r = Math.min(corner, size, width / 2)
  const turn = down ? -r : r
  return `M${left},${from}V${end + turn}Q${left},${end} ${left + r},${end}H${left + width - r}Q${left + width},${end} ${left + width},${end + turn}V${from}Z`
}

/** Points are not side by side, so color alone does not tell more than three series apart. */
function shape(series: number, x: number, y: number): string {
  if (series % 4 === 1) return `M${x - 4.5},${y - 4.5}h9v9h-9Z`
  if (series % 4 === 2) return `M${x},${y - 5.5}l5.5,10h-11Z`
  if (series % 4 === 3) return `M${x},${y - 6}l6,6l-6,6l-6,-6Z`
  return `M${x - 5},${y}a5,5 0 1,0 10,0a5,5 0 1,0 -10,0Z`
}

function Pie({ data: { rows, x, series }, donut, format, t }: { data: Data; donut: boolean; format: string; t: Translate }): ReactNode {
  const all = rows.flatMap((row) => {
    const size = num(row[series[0]!])
    return size !== undefined && size > 0 ? [{ name: shown(row[x]), size }] : []
  })
  // More parts than colors: the last ones become one.
  const parts = all.length <= MAX_SERIES ? all : [...all.slice(0, MAX_SERIES - 1), { name: t('otherSlices', { count: all.length - MAX_SERIES + 1 }), size: all.slice(MAX_SERIES - 1).reduce((sum, part) => sum + part.size, 0) }]
  const total = parts.reduce((sum, part) => sum + part.size, 0)
  if (total === 0) return <div className={css.caption}>{t('chartEmpty')}</div>
  const share = (size: number): string => `${(size / total * 100).toFixed(size / total < 0.1 ? 1 : 0)}%`
  // A circle whose outline is as long as 100, and as wide as the ring.
  const [radius, width] = donut ? [38, 20] : [25, 50]
  const around = 2 * Math.PI * radius
  let start = 0
  return (
    <div className={css.pie}>
      <svg viewBox="0 0 100 100" role="img" aria-label={t(donut ? 'donutChartAria' : 'pieChartAria', { series: clip(series[0]!, 60), x: clip(x, 60) })}>
        {parts.map((part, index) => {
          const length = part.size / total * around
          const gap = parts.length > 1 ? Math.min(1, length / 2) : 0
          const offset = -start
          start += length
          return (
            <circle key={index} cx={50} cy={50} r={radius} fill="none" stroke={color(index)} strokeWidth={width} strokeDasharray={`${length - gap} ${around}`} strokeDashoffset={offset} transform="rotate(-90 50 50)">
              <title>{`${part.name}: ${shown(part.size)} (${share(part.size)})`}</title>
            </circle>
          )
        })}
      </svg>
      <div className={css.parts}>
        {parts.map((part, index) => (
          <span key={index}><i className={css.key} style={{ background: color(index) }} /><span>{clip(part.name, 40)}</span><b>{format === 'percent' ? share(part.size) : unit(format, shown(part.size))}</b></span>
        ))}
      </div>
    </div>
  )
}
