/** The overview of a session, the prompt and tools in effect, the context of the next request, and the stored entries. */
import { useEffect, useState, type ReactNode } from 'react'
import { contextOf, type Detail, type Entry, type Json, type Network, type Overview, type Price, type Prompt, type Totals } from '../shared.ts'
import { bytes, compact, costText, count, dollars, duration, estimate, moment, percent } from '../format.ts'
import { engineAnswered, useTranslate, type Translate } from './locales.ts'
import { Block, Copy, Figures, Fold, Json as JsonView, Mono, Pairs, Raw } from './parts.tsx'
import { networkFigures, type Target } from './NetworkSection.tsx'
import { fetchEvent } from './TraceSection.tsx'
import css from './SessionInfo.module.css'

/** Sums, as the figures show them. */
export function usageFigures(tr: Translate, { usage, modelCalls, toolCalls, errors, cost }: Totals): (readonly [string, ReactNode])[] {
  const context = contextOf(usage)
  return [
    [tr('modelCalls'), count(modelCalls)],
    [tr('toolCalls'), count(toolCalls)],
    [tr('errors'), <span className={errors > 0 ? css.error : undefined} key="errors">{count(errors)}</span>],
    [tr('input'), compact(context)],
    [tr('output'), compact(usage.output)],
    [tr('cacheHit'), percent(usage.cacheRead, context)],
    [tr('cost'), costText(cost, modelCalls, tr)],
  ]
}

/** What a price is, for the pointer: the amounts for a million tokens. */
function priceTitle(tr: Translate, price: Price | null): string {
  if (price === null) return tr('priceUnknown')
  const { input, output, cacheRead, cacheWrite, larger, from } = price
  return tr('priceTitle', {
    cacheRead: dollars(cacheRead ?? input),
    cacheWrite: dollars(cacheWrite ?? input),
    from: tr(from === 'own' ? 'yourPrice' : 'fromList'),
    input: dollars(input),
    output: dollars(output),
  }) + (larger.length > 0 ? tr('priceLarger') : '')
}

/** The engine knows these two states of an agent. */
const stateText = (tr: Translate, state: string): string => state === 'running' ? tr('stateRunning') : state === 'idle' ? tr('stateIdle') : state

/** The session as the engine has it, with its usage by model, its subagents and the engine's process. */
export function OverviewSection({ overview, network, go, t }: { overview: Overview; network: Network | undefined; go: (target: Target) => void; t: Translate | undefined }) {
  const tr = useTranslate(t)
  const { session, totals } = overview
  return (
    <>
      <Figures figures={[[tr('runs'), count(overview.turns)], ...usageFigures(tr, totals)]} />
      {network === undefined || network.requests === 0 ? null : (
        <Block end={<button className={css.link} onClick={() => { go({ section: 'network' }) }} type="button">{tr('openNetwork')}</button>} title={tr('sectionNetwork')}>
          <Figures figures={networkFigures(tr, network)} />
        </Block>
      )}
      <Block title={tr('session')}>
        <Pairs pairs={[
          [tr('sessionId'), <Mono key="id">{session.id}</Mono>],
          [tr('created'), moment(session.createdAt)],
          [tr('state'), overview.state === null ? tr('noAgent') : <span key="state">{stateText(tr, overview.state)}</span>],
          [tr('model'), session.model],
          [tr('provider'), session.provider === null ? null : <Mono key="provider">{session.provider}</Mono>],
          [tr('reasoning'), session.effort],
          [tr('contextWindow'), session.contextWindow === null ? null : compact(session.contextWindow)],
          [tr('folder'), session.cwd === null ? null : <Mono key="cwd">{session.cwd}</Mono>],
          [tr('preset'), session.preset],
          [tr('parent'), session.parent === null ? null : <Mono key="parent">{session.parent}</Mono>],
          [tr('origin'), session.origin],
          [tr('entries'), count(session.entries)],
        ]} />
      </Block>
      {overview.models.length === 0 ? null : (
        <Block title={tr('usageByModel')} note={tr('usageNote', { date: overview.pricesFrom, unknown: totals.cost.unknown > 0 ? tr('usageUnknownNote', { count: count(totals.cost.unknown), total: count(totals.modelCalls) }) : '' })}>
          <table className={css.table}>
            <thead>
              <tr><th>{tr('model')}</th><th className={css.number}>{tr('calls')}</th><th className={css.number}>{tr('input')}</th><th className={css.number}>{tr('cacheRead')}</th><th className={css.number}>{tr('cacheWrite')}</th><th className={css.number}>{tr('output')}</th><th className={css.number}>{tr('cost')}</th></tr>
            </thead>
            <tbody>
              {overview.models.map(({ model, calls, usage, cost }) => (
                <tr key={model}>
                  <td className={css.mono}>{model}</td>
                  <td className={css.number}>{count(calls)}</td>
                  <td className={css.number}>{compact(contextOf(usage))}</td>
                  <td className={css.number}>{compact(usage.cacheRead)}</td>
                  <td className={css.number}>{compact(usage.cacheWrite)}</td>
                  <td className={css.number}>{compact(usage.output)}</td>
                  <td className={css.number}>{costText(cost, calls, tr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pairs pairs={overview.models.map(({ model, price }) => [model, priceTitle(tr, price)])} />
        </Block>
      )}
      {overview.children.length === 0 ? null : (
        <Block note={tr('subagentsNote')} title={tr('subagents')}>
          <table className={css.table}>
            <thead><tr><th>{tr('name')}</th><th>{tr('mode')}</th><th>{tr('state')}</th></tr></thead>
            <tbody>
              {overview.children.map((child) => (
                <tr key={child.id}>
                  <td><span>{child.name === '' ? tr('unnamed') : child.name}</span> <span className={`${css.faded} ${css.mono}`}>{child.id}</span></td>
                  <td>{child.mode}</td>
                  <td className={child.state === 'running' ? undefined : css.faded}>{child.state === null ? tr('closed') : stateText(tr, child.state)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      )}
      <Block title={tr('engineProcess')}>
        <Figures figures={[
          [tr('processId'), String(overview.process.pid)],
          [tr('runtime'), overview.process.runtime],
          [tr('upFor'), duration(overview.process.uptimeMs, tr)],
          [tr('memory'), bytes(overview.process.memory, tr)],
        ]} />
      </Block>
    </>
  )
}

/** The size of a tool as the model reads it: its description and its parameters. */
const toolSize = (tool: Prompt['tools'][number]): number => tool.description.length + JSON.stringify(tool.parameters).length

/** The system prompt the model has, section by section, and the tools declared to it. */
export function PromptSection({ detail, t }: { detail: Detail; t: Translate | undefined }) {
  const tr = useTranslate(t)
  const { prompt } = detail
  const whole = [prompt.content, ...prompt.sections.map((section) => section.text)].filter(Boolean).join('\n\n')
  const tools = prompt.tools.reduce((sum, tool) => sum + toolSize(tool), 0)
  return (
    <>
      <Block
        end={<span className={css.faded}>{tr('promptSectionsCount', { count: count(prompt.sections.length), size: estimate(whole.length, tr) })}</span>}
        note={tr('promptNote')}
        title={tr('systemPromptInEffect')}
      >
        <div className={css.rawBar}>{whole === '' ? null : <Copy label={tr('copyPrompt')} text={whole} t={t} />}</div>
        {prompt.content === '' ? null : (
          <Fold end={<span className={css.faded}>{estimate(prompt.content.length, tr)}</span>} title={tr('textOutsideSections')}>
            <Raw text={prompt.content} t={t} />
          </Fold>
        )}
        {prompt.sections.map((section) => (
          <Fold end={<span className={css.faded}>{estimate(section.text.length, tr)}</span>} key={section.name} title={<Mono>{section.name}</Mono>}>
            <Raw text={section.text} t={t} />
          </Fold>
        ))}
        {prompt.sections.length === 0 && prompt.content === '' ? <p className={css.note}>{tr('noSystemPrompt')}</p> : null}
      </Block>
      <Block end={<span className={css.faded}>{tr('toolsCount', { count: count(prompt.tools.length), size: estimate(tools, tr) })}</span>} title={tr('toolsInEffect')}>
        {prompt.tools.map((tool) => (
          <Fold
            end={<span className={css.faded}>{estimate(toolSize(tool), tr)}{tool.deferred ? tr('deferredSuffix') : ''}</span>}
            key={tool.name}
            title={<Mono>{tool.name}</Mono>}
          >
            <Raw text={tool.description} t={t} />
            <JsonView t={t} value={tool.parameters} />
          </Fold>
        ))}
        {prompt.tools.length === 0 ? <p className={css.note}>{tr('noTools')}</p> : null}
      </Block>
    </>
  )
}

/** A message's role, as the pane names it. */
const roleLabel = (tr: Translate, role: Detail['context']['messages'][number]['role']): string => {
  switch (role) {
    case 'system': return tr('roleSystem')
    case 'developer': return tr('roleDeveloper')
    case 'user': return tr('user')
    case 'assistant': return tr('assistant')
    case 'tool': return tr('toolResults')
  }
}

/** What the next request sends, by part, beside the provider's count of the last request. */
export function ContextSection({ detail, t }: { detail: Detail; t: Translate | undefined }) {
  const tr = useTranslate(t)
  const { prompt, context } = detail
  const sum = (role: Detail['context']['messages'][number]['role']): number => context.messages.filter((message) => message.role === role).reduce((total, message) => total + message.chars, 0)
  const parts = [
    { chars: prompt.content.length + prompt.sections.reduce((total, section) => total + section.text.length, 0), key: 'partSystem', label: tr('partSystemPrompt') },
    { chars: prompt.tools.reduce((total, tool) => total + toolSize(tool), 0), key: 'partTools', label: tr('tools') },
    { chars: sum('user') + sum('developer'), key: 'partUser', label: tr('user') },
    { chars: sum('assistant'), key: 'partAssistant', label: tr('assistant') },
    { chars: sum('tool'), key: 'partTool', label: tr('toolResults') },
  ]
  const total = Math.max(1, parts.reduce((sum, part) => sum + part.chars, 0))
  const last = context.last
  return (
    <>
      <Block note={tr('contextNote')} title={tr('contextTitle')}>
        {/* The figures below say the same. */}
        <div aria-hidden="true" className={css.stack}>
          {parts.map((part) => (
            <div className={css[part.key]} key={part.key} style={{ width: `${(part.chars / total) * 100}%` }} title={tr('labelSize', { label: part.label, size: estimate(part.chars, tr) })} />
          ))}
        </div>
        <Figures figures={parts.map((part) => [part.label, <span key={part.key}><span className={`${css.swatch} ${css[part.key]}`} />{estimate(part.chars, tr)}</span>])} />
        <Pairs pairs={[
          [tr('startsAt'), context.startsAt === null ? tr('sessionStart') : tr('entryAfterCompaction', { count: count(context.startsAt) })],
          [tr('messages'), count(context.count)],
        ]} />
      </Block>
      {last === null ? null : (
        <Block title={tr('lastRequest')}>
          <Figures figures={[
            [tr('started'), moment(last.at)],
            [tr('model'), last.model],
            [tr('input'), count(contextOf(last.usage))],
            [tr('cacheRead'), count(last.usage.cacheRead)],
            [tr('cacheWrite'), count(last.usage.cacheWrite)],
            [tr('output'), count(last.usage.output)],
          ]} />
        </Block>
      )}
      <Fold title={tr('messagesFold', { count: count(context.messages.length) })}>
        <table className={css.table}>
          <thead><tr><th className={css.number}>#</th><th>{tr('roleColumn')}</th><th>{tr('tool')}</th><th className={css.number}>{tr('size')}</th></tr></thead>
          <tbody>
            {context.messages.map((message, index) => (
              <tr key={index}>
                <td className={css.number}>{index + 1}</td>
                <td>{roleLabel(tr, message.role)}</td>
                <td className={css.mono}>{message.tool ?? ''}</td>
                <td className={css.number}>{estimate(message.chars, tr)}{message.images > 0 ? message.images === 1 ? tr('imagesOne') : tr('imagesMany', { count: count(message.images) }) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Fold>
    </>
  )
}

/** The whole event of one entry, loaded on demand. */
function EventJson({ session, seq, t }: { session: string; seq: number; t: Translate | undefined }) {
  const tr = useTranslate(t)
  const [entry, setEntry] = useState<Json | undefined>(undefined)
  useEffect(() => {
    let current = true
    void fetchEvent(session, seq).then((value) => { if (current) setEntry(value) }, (error: unknown) => { if (current) setEntry({ error: engineAnswered(tr, error instanceof Error ? error.message : String(error)) }) })
    return () => { current = false }
  }, [session, seq, tr])
  return entry === undefined ? <p className={css.note}>{tr('loading')}</p> : <JsonView t={t} value={entry} />
}

/** What the pane's data section needs. */
export interface DataProps {
  session: string
  overview: Overview | undefined
  entries: readonly Entry[]
  more: boolean
  busy: boolean
  error: string | undefined
  earlier: () => void
  t: Translate | undefined
}

/** The session's record and every entry as stored, newest first, each opening to its JSON. */
export function DataSection({ session, overview, entries, more, busy, error, earlier, t }: DataProps) {
  const tr = useTranslate(t)
  return (
    <>
      {overview === undefined ? null : (
        <Block title={tr('sessionRecord')}>
          <JsonView t={t} value={overview.session} />
        </Block>
      )}
      <Block note={tr('entriesNote')} title={tr('entries')}>
        {error === undefined ? null : <p className={css.error}>{engineAnswered(tr, error)}</p>}
        {[...entries].reverse().map((entry) => (
          <Fold end={<span className={css.faded}>{entry.kind}</span>} key={entry.seq} title={<Mono>#{entry.seq} {entry.type}</Mono>}>
            <EventJson seq={entry.seq} session={session} t={t} />
          </Fold>
        ))}
        {entries.length === 0 && error === undefined ? <p className={css.note}>{tr('loading')}</p> : null}
        {more ? <button className={css.link} disabled={busy} onClick={earlier} type="button">{busy ? tr('loading') : tr('loadEarlier')}</button> : null}
      </Block>
    </>
  )
}
