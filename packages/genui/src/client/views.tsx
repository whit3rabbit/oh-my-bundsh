/**
 * The components a card can have. Everything here was written by a model, or by whoever wrote what the model read: draw
 * text as text, take colors and sizes only from the lists below, and treat a value of the wrong type as missing.
 */
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react'
import { Button, Checkbox, Input, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { isAction, isBinding, isComponent, type Json } from '../vendor/types.ts'
import css from './Card.module.css'
import { Chart } from './chart.tsx'
import type { State } from './evaluate.ts'
import { type Key } from './locales.ts'
import { list, MAX_ROWS, num, shown, str } from './values.ts'

export interface CardContext {
  state: State
  /** The card is still being written, so nothing can be used yet. */
  waiting: boolean
  set: (name: string, value: Json) => void
  /** `pointer` names the action in the tree. Null: the button has none, and says its label. */
  click: (pointer: string | null, label: string) => void
  open: (address: string) => void
  /** The card chrome's copy. `CardFence` always sets it, English without the host's locale service. */
  t: (key: Key, params?: Record<string, string | number>) => string
}

interface ViewProps { props: Record<string, Json>; path: string; card: CardContext }

/** The address, if it is one of a website. A model can write `javascript:` here, and genui passes it on. */
export function webAddress(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined
  } catch {
    return undefined
  }
}

const one = (value: Json | undefined, names: readonly string[], fallback: string): string =>
  typeof value === 'string' && names.includes(value) ? value : fallback
const gapOf = (value: Json | undefined, fallback: number): number => Math.min(Math.max(num(value) ?? fallback, 0), 12) * 4
const ALIGN: Record<string, string> = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch', between: 'space-between' }
const alignOf = (value: Json | undefined, fallback: string): string => ALIGN[one(value, Object.keys(ALIGN), fallback)]!
const TONES = ['ink', 'muted', 'faint', 'info', 'success', 'warning', 'danger', 'neutral']
const toneOf = (value: Json | undefined, fallback: string): string => css[`tone-${one(value, TONES, fallback)}`]!

/** `**bold**` and `` `code` ``, which models write everywhere. Nothing else is read as Markdown. */
function rich(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/u).map((part, index) => {
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return <code key={index} className={css.code}>{part.slice(1, -1)}</code>
    return part
  })
}

/** A value anywhere in the tree: a component, or something to write down. */
function Item({ value, path, card }: { value: Json | undefined; path: string; card: CardContext }): ReactNode {
  if (value === undefined || value === null) return null
  if (isBinding(value)) return shown(card.state[value.$binding])
  if (!isComponent(value)) return typeof value === 'object' ? null : rich(shown(value))
  const View = Object.hasOwn(VIEWS, value.type) ? VIEWS[value.type] : undefined
  return View === undefined ? null : <View props={value.props} path={`${path}/props`} card={card} />
}

function Children({ props, path, card }: ViewProps): ReactNode {
  return list(props.children).map((child, index) => <Item key={index} value={child} path={`${path}/children/${index}`} card={card} />)
}

/** The value of an input, and how to change it. An input that names no `$variable` cannot be changed. */
function useBound(value: Json | undefined, card: CardContext): [Json | undefined, ((next: Json) => void) | undefined] {
  if (value === undefined || !isBinding(value)) return [value, undefined]
  const name = value.$binding
  return [card.state[name], card.waiting ? undefined : (next) => { card.set(name, next) }]
}

function Slider({ props, card }: ViewProps): ReactNode {
  const id = useId()
  const [value, change] = useBound(props.value, card)
  const min = num(props.min) ?? 0
  const max = Math.max(num(props.max) ?? 100, min)
  const step = num(props.step)
  const now = Math.min(Math.max(num(value) ?? min, min), max)
  const unit = str(props.unit)
  const text = /^[$€£¥]$/u.test(unit) ? `${unit}${shown(now)}` : `${shown(now)}${unit === '' || unit === '%' ? unit : ` ${unit}`}`
  return (
    <div className={css.field}>
      <label className={css.fieldLabel} htmlFor={id}><span>{str(props.label)}</span><output className={css.number}>{text}</output></label>
      <input id={id} className={css.slider} type="range" min={min} max={max} step={step !== undefined && step > 0 ? step : 'any'} value={now}
        disabled={change === undefined} aria-label={str(props.label) || card.t('valueLabel')} aria-valuetext={text}
        onChange={(event) => { change?.(Number(event.target.value)) }} />
    </div>
  )
}

interface Option { value: string; label: string }
function optionsOf(value: Json | undefined): Option[] {
  const options = list(value).slice(0, MAX_ROWS).flatMap((item): Option[] => {
    if (typeof item === 'string' || typeof item === 'number') return [{ value: String(item), label: String(item) }]
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return []
    const chosen = str(item.value)
    return chosen === '' ? [] : [{ value: chosen, label: str(item.label) || chosen }]
  })
  return [...new Map(options.map(option => [option.value, option])).values()]
}

function SegmentedControl({ props, card }: ViewProps): ReactNode {
  const name = useId()
  const [value, change] = useBound(props.value, card)
  return (
    <div className={css.segments} role="radiogroup">
      {optionsOf(props.options).map(option => (
        <label key={option.value} className={css.segment}>
          <input type="radio" name={name} checked={str(value) === option.value} disabled={change === undefined} onChange={() => { change?.(option.value) }} />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  )
}

function Select({ props, card }: ViewProps): ReactNode {
  const id = useId()
  const [value, change] = useBound(props.value, card)
  const options = optionsOf(props.options)
  const now = str(value)
  return (
    <div className={css.field}>
      {str(props.label) !== '' && <label className={css.fieldLabel} htmlFor={id}>{str(props.label)}</label>}
      <select id={id} className={css.select} value={now} disabled={change === undefined} onChange={(event) => { change?.(event.target.value) }}>
        {!options.some(option => option.value === now) && <option value={now} disabled>{str(props.placeholder) || card.t('choose')}</option>}
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}

function InputView({ props, card }: ViewProps): ReactNode {
  const id = useId()
  const [value, change] = useBound(props.value, card)
  const numeric = props.type === 'number'
  const outside = shown(value, false)
  // What is typed can be no number yet, such as "1." or nothing. Keep it here until it is one.
  const [typed, setTyped] = useState(outside)
  useEffect(() => { setTyped(last => numeric && last !== '' && Number(last) === Number(outside) ? last : outside) }, [outside, numeric])
  return (
    <div className={css.field}>
      {str(props.label) !== '' && <label className={css.fieldLabel} htmlFor={id}>{str(props.label)}</label>}
      <Input id={id} value={typed} inputMode={numeric ? 'decimal' : 'text'} placeholder={str(props.placeholder)} disabled={change === undefined} maxLength={1_000}
        onChange={(event) => {
          const text = event.target.value
          setTyped(text)
          if (!numeric) change?.(text)
          else if (text.trim() !== '' && Number.isFinite(Number(text))) change?.(Number(text))
        }} />
    </div>
  )
}

function CheckboxView({ props, card }: ViewProps): ReactNode {
  const [value, change] = useBound(props.checked, card)
  return <Checkbox checked={value === true} label={str(props.label)} disabled={change === undefined} onChange={(next) => { change?.(next) }} />
}

function ButtonView({ props, path, card }: ViewProps): ReactNode {
  const label = str(props.label)
  const action = props.action !== undefined && isAction(props.action) ? props.action : undefined
  const opens = action?.actions.flatMap(step => step !== null && typeof step === 'object' && !Array.isArray(step) && step.action === 'OpenUrl' ? webAddress(list(step.args)[0]) ?? [] : [])
  const leads = opens?.join('\n') ?? ''
  return (
    // Where it leads, before the click.
    <Tooltip label={leads} disabled={leads === ''} side="top" portal>
    <Button size="sm" variant={one(props.variant, ['solid', 'outline', 'soft', 'ghost'], 'outline') === 'solid' ? 'primary' : 'outline'}
      disabled={card.waiting || props.disabled === true || label === ''}
      aria-description={leads || undefined}
      onClick={() => { card.click(action === undefined ? null : `${path}/action`, label) }}>
      {label}
    </Button>
    </Tooltip>
  )
}

function Table({ props, path, card }: ViewProps): ReactNode {
  const columns = list(props.columns).slice(0, 20)
  const rows = list(props.rows)
  const drawn = rows.slice(0, MAX_ROWS).map(row => list(row).slice(0, columns.length))
  const numeric = columns.map((_, column) => drawn.length > 0 && drawn.every(row => row[column] === null || row[column] === undefined || typeof row[column] === 'number'))
  return (
    <div className={css.scroll}>
      <table className={css.table}>
        <thead><tr>{columns.map((column, index) => <th key={index} scope="col" className={numeric[index] ? css.number : undefined}>{shown(column)}</th>)}</tr></thead>
        <tbody>
          {drawn.map((row, index) => (
            <tr key={index}>{columns.map((_, column) => (
              <td key={column} className={numeric[column] ? css.number : undefined}><Item value={row[column]} path={`${path}/rows/${index}/${column}`} card={card} /></td>
            ))}</tr>
          ))}
        </tbody>
      </table>
      {rows.length > drawn.length && <p className={css.caption}>{card.t('moreRows', { count: rows.length - drawn.length })}</p>}
    </div>
  )
}

function Link({ props, card }: ViewProps): ReactNode {
  const url = webAddress(props.url)
  const text = str(props.text)
  if (url === undefined) return <span>{text}</span>
  return <Tooltip label={url} side="top" portal><a className={css.link} href={url} aria-description={url} target="_blank" rel="noopener noreferrer" onClick={(event) => { event.preventDefault(); card.open(url) }}>{text || url}</a></Tooltip>
}

const VIEWS: Record<string, (view: ViewProps) => ReactNode> = {
  Col: view => <div className={css.col} style={{ gap: gapOf(view.props.gap, 3), alignItems: alignOf(view.props.align, 'stretch') }}><Children {...view} /></div>,
  Row: view => (
    <div className={css.row} style={{ gap: gapOf(view.props.gap, 2), alignItems: alignOf(view.props.align, 'center'), justifyContent: alignOf(view.props.justify, 'start') }}><Children {...view} /></div>
  ),
  Grid: (view) => {
    const columns = Math.min(Math.max(Math.round(num(view.props.columns) ?? 2), 1), 12)
    return <div className={css.grid} style={{ 'gap': gapOf(view.props.gap, 3), '--bundsh-genui-columns': columns } as CSSProperties}><Children {...view} /></div>
  },
  Card: view => <div className={view.props.variant === 'soft' ? css.soft : css.panel} style={{ gap: gapOf(view.props.gap, 3) }}><Children {...view} /></div>,
  Divider: () => <hr className={css.divider} />,
  Title: ({ props }) => <div role="heading" aria-level={4} className={`${css[`title-${one(props.size, ['sm', 'md', 'lg', 'xl', '2xl', '3xl'], 'md')}`]} ${toneOf(props.color, 'ink')}`}>{rich(shown(props.text))}</div>,
  Text: ({ props, path, card }) => (
    <div className={`${css[`text-${one(props.size, ['xs', 'sm', 'md', 'lg'], 'md')}`]} ${toneOf(props.color, 'ink')}`}
      style={{ fontWeight: { medium: 500, semibold: 600 }[one(props.weight, ['medium', 'semibold'], '')], fontStyle: props.italic === true ? 'italic' : undefined, textDecoration: props.lineThrough === true ? 'line-through' : undefined }}>
      {Array.isArray(props.text)
        ? props.text.map((item, index) => <Item key={index} value={item} path={`${path}/text/${index}`} card={card} />)
        : rich(shown(props.text))}
    </div>
  ),
  Caption: ({ props }) => <div className={`${css.caption} ${toneOf(props.color, 'muted')}`}>{rich(shown(props.text))}</div>,
  Badge: ({ props }) => <span className={`${css.badge} ${toneOf(props.color, 'neutral')}`}>{shown(props.text)}</span>,
  List: ({ props }) => {
    const items = list(props.items).slice(0, MAX_ROWS).map((item, index) => <li key={index}>{rich(shown(item))}</li>)
    if (props.marker === 'number') return <ol className={css.list}>{items}</ol>
    return <ul className={css.list} style={props.marker === 'none' ? { listStyle: 'none', paddingInlineStart: 0 } : undefined}>{items}</ul>
  },
  Link,
  Table,
  Chart: view => <Chart props={view.props} t={view.card.t} />,
  Slider,
  SegmentedControl,
  Select,
  Checkbox: CheckboxView,
  Input: InputView,
  Button: ButtonView,
}

export function Draw({ root, card }: { root: Json; card: CardContext }): ReactNode {
  return <Item value={root} path="" card={card} />
}
