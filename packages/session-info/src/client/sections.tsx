/** The overview of a session, the prompt and tools in effect, the context of the next request, and the stored entries. */
import { useEffect, useState, type ReactNode } from 'react'
import { contextOf, type Detail, type Entry, type Json, type Network, type Overview, type Price, type Prompt, type Totals } from '../shared.ts'
import { bytes, compact, costText, count, dollars, duration, estimate, moment, percent } from '../format.ts'
import { Block, Copy, Figures, Fold, Json as JsonView, Mono, Pairs, Raw } from './parts.tsx'
import { networkFigures, type Target } from './NetworkSection.tsx'
import { fetchEvent } from './TraceSection.tsx'
import css from './SessionInfo.module.css'

/** Sums, as the figures show them. */
export function usageFigures({ usage, modelCalls, toolCalls, errors, cost }: Totals): (readonly [string, ReactNode])[] {
  const context = contextOf(usage)
  return [
    ['Model calls', count(modelCalls)],
    ['Tool calls', count(toolCalls)],
    ['Errors', <span className={errors > 0 ? css.error : undefined} key="errors">{count(errors)}</span>],
    ['Input', compact(context)],
    ['Output', compact(usage.output)],
    ['Cache hit', percent(usage.cacheRead, context)],
    ['Cost', costText(cost, modelCalls)],
  ]
}

/** What a price is, for the pointer: the amounts for a million tokens. */
function priceTitle(price: Price | null): string {
  if (price === null) return 'No price is known for this model. You can set one under Settings > Prices.'
  const { input, output, cacheRead, cacheWrite, larger, from } = price
  return `${from === 'own' ? 'Your price' : 'From the price list'}, for a million tokens: input ${dollars(input)}, output ${dollars(output)}, cache read ${dollars(cacheRead ?? input)}, cache write ${dollars(cacheWrite ?? input)}${larger.length > 0 ? '. Calls with a large input cost more' : ''}`
}

/** The session as the engine has it, with its usage by model, its subagents and the engine's process. */
export function OverviewSection({ overview, network, go }: { overview: Overview; network: Network | undefined; go: (target: Target) => void }) {
  const { session, totals } = overview
  return (
    <>
      <Figures figures={[['Runs', count(overview.turns)], ...usageFigures(totals)]} />
      {network === undefined || network.requests === 0 ? null : (
        <Block end={<button className={css.link} onClick={() => { go({ section: 'network' }) }} type="button">Open Network</button>} title="Network">
          <Figures figures={networkFigures(network)} />
        </Block>
      )}
      <Block title="Session">
        <Pairs pairs={[
          ['Session id', <Mono key="id">{session.id}</Mono>],
          ['Created', moment(session.createdAt)],
          ['State', overview.state === null ? 'No agent' : <span key="state">{overview.state}</span>],
          ['Model', session.model],
          ['Provider', session.provider === null ? null : <Mono key="provider">{session.provider}</Mono>],
          ['Reasoning', session.effort],
          ['Context window', session.contextWindow === null ? null : compact(session.contextWindow)],
          ['Folder', session.cwd === null ? null : <Mono key="cwd">{session.cwd}</Mono>],
          ['Preset', session.preset],
          ['Parent', session.parent === null ? null : <Mono key="parent">{session.parent}</Mono>],
          ['Origin', session.origin],
          ['Entries', count(session.entries)],
        ]} />
      </Block>
      {overview.models.length === 0 ? null : (
        <Block title="Usage by model" note={`Every model call in the session, failed and interrupted ones included. Cost is an estimate with prices of ${overview.pricesFrom}, not your bill, and leaves out subagents. ${totals.cost.unknown > 0 ? `${count(totals.cost.unknown)} of ${count(totals.modelCalls)} calls are not in it: their price or tokens are not known. ` : ''}See Settings > Prices.`}>
          <table className={css.table}>
            <thead>
              <tr><th>Model</th><th className={css.number}>Calls</th><th className={css.number}>Input</th><th className={css.number}>Cache read</th><th className={css.number}>Cache write</th><th className={css.number}>Output</th><th className={css.number}>Cost</th></tr>
            </thead>
            <tbody>
              {overview.models.map(({ model, calls, usage, cost, price }) => (
                <tr key={model}>
                  <td className={css.mono}>{model}</td>
                  <td className={css.number}>{count(calls)}</td>
                  <td className={css.number}>{compact(contextOf(usage))}</td>
                  <td className={css.number}>{compact(usage.cacheRead)}</td>
                  <td className={css.number}>{compact(usage.cacheWrite)}</td>
                  <td className={css.number}>{compact(usage.output)}</td>
                  <td className={css.number} title={priceTitle(price)}>{costText(cost, calls)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      )}
      {overview.children.length === 0 ? null : (
        <Block title="Subagents" note="Sessions this session started, with their state now.">
          <table className={css.table}>
            <thead><tr><th>Name</th><th>Mode</th><th>State</th></tr></thead>
            <tbody>
              {overview.children.map((child) => (
                <tr key={child.id}>
                  <td><span>{child.name === '' ? 'Unnamed' : child.name}</span> <span className={`${css.faded} ${css.mono}`}>{child.id}</span></td>
                  <td>{child.mode}</td>
                  <td className={child.state === 'running' ? undefined : css.faded}>{child.state ?? 'closed'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      )}
      <Block title="Engine process">
        <Figures figures={[
          ['Process id', String(overview.process.pid)],
          ['Runtime', overview.process.runtime],
          ['Up for', duration(overview.process.uptimeMs)],
          ['Memory', bytes(overview.process.memory)],
        ]} />
      </Block>
    </>
  )
}

/** The size of a tool as the model reads it: its description and its parameters. */
const toolSize = (tool: Prompt['tools'][number]): number => tool.description.length + JSON.stringify(tool.parameters).length

/** The system prompt the model has, section by section, and the tools declared to it. */
export function PromptSection({ detail }: { detail: Detail }) {
  const { prompt } = detail
  const whole = [prompt.content, ...prompt.sections.map((section) => section.text)].filter(Boolean).join('\n\n')
  const tools = prompt.tools.reduce((sum, tool) => sum + toolSize(tool), 0)
  return (
    <>
      <Block
        end={<span className={css.faded}>{count(prompt.sections.length)} sections · {estimate(whole.length)}</span>}
        note="What the model was sent, replayed from the system messages of the session, in their order. It is not a fresh render."
        title="System prompt in effect"
      >
        <div className={css.rawBar}>{whole === '' ? null : <Copy label="Copy the prompt" text={whole} />}</div>
        {prompt.content === '' ? null : (
          <Fold end={<span className={css.faded}>{estimate(prompt.content.length)}</span>} title="Text outside the sections">
            <Raw text={prompt.content} />
          </Fold>
        )}
        {prompt.sections.map((section) => (
          <Fold end={<span className={css.faded}>{estimate(section.text.length)}</span>} key={section.name} title={<Mono>{section.name}</Mono>}>
            <Raw text={section.text} />
          </Fold>
        ))}
        {prompt.sections.length === 0 && prompt.content === '' ? <p className={css.note}>The model has no system prompt.</p> : null}
      </Block>
      <Block end={<span className={css.faded}>{count(prompt.tools.length)} tools · {estimate(tools)}</span>} title="Tools in effect">
        {prompt.tools.map((tool) => (
          <Fold
            end={<span className={css.faded}>{estimate(toolSize(tool))}{tool.deferred ? ' · deferred' : ''}</span>}
            key={tool.name}
            title={<Mono>{tool.name}</Mono>}
          >
            <Raw text={tool.description} />
            <JsonView value={tool.parameters} />
          </Fold>
        ))}
        {prompt.tools.length === 0 ? <p className={css.note}>No tools are declared to the model.</p> : null}
      </Block>
    </>
  )
}

const ROLES: Record<Detail['context']['messages'][number]['role'], string> = { system: 'System', developer: 'Developer', user: 'User', assistant: 'Assistant', tool: 'Tool results' }

/** What the next request sends, by part, beside the provider's count of the last request. */
export function ContextSection({ detail }: { detail: Detail }) {
  const { prompt, context } = detail
  const sum = (role: Detail['context']['messages'][number]['role']): number => context.messages.filter((message) => message.role === role).reduce((total, message) => total + message.chars, 0)
  const parts = [
    { key: 'partSystem', label: 'System prompt', chars: prompt.content.length + prompt.sections.reduce((total, section) => total + section.text.length, 0) },
    { key: 'partTools', label: 'Tools', chars: prompt.tools.reduce((total, tool) => total + toolSize(tool), 0) },
    { key: 'partUser', label: 'User', chars: sum('user') + sum('developer') },
    { key: 'partAssistant', label: 'Assistant', chars: sum('assistant') },
    { key: 'partTool', label: 'Tool results', chars: sum('tool') },
  ]
  const total = Math.max(1, parts.reduce((sum, part) => sum + part.chars, 0))
  const last = context.last
  return (
    <>
      <Block note="Sizes are estimated from characters, about four a token. The last request's tokens are the provider's own count." title="Context of the next request">
        <div className={css.stack}>
          {parts.map((part) => (
            <div className={css[part.key]} key={part.key} style={{ width: `${(part.chars / total) * 100}%` }} title={`${part.label}: ${estimate(part.chars)}`} />
          ))}
        </div>
        <Figures figures={parts.map((part) => [part.label, <span key={part.key}><span className={`${css.swatch} ${css[part.key]}`} />{estimate(part.chars)}</span>])} />
        <Pairs pairs={[
          ['Starts at', context.startsAt === null ? 'The start of the session' : `Entry ${count(context.startsAt)}, after a compaction`],
          ['Messages', count(context.count)],
        ]} />
      </Block>
      {last === null ? null : (
        <Block title="Last request">
          <Figures figures={[
            ['Started', moment(last.at)],
            ['Model', last.model],
            ['Input', count(contextOf(last.usage))],
            ['Cache read', count(last.usage.cacheRead)],
            ['Cache write', count(last.usage.cacheWrite)],
            ['Output', count(last.usage.output)],
          ]} />
        </Block>
      )}
      <Fold title={`Messages · ${count(context.messages.length)}`}>
        <table className={css.table}>
          <thead><tr><th className={css.number}>#</th><th>Role</th><th>Tool</th><th className={css.number}>Size</th></tr></thead>
          <tbody>
            {context.messages.map((message, index) => (
              <tr key={index}>
                <td className={css.number}>{index + 1}</td>
                <td>{ROLES[message.role]}</td>
                <td className={css.mono}>{message.tool ?? ''}</td>
                <td className={css.number}>{estimate(message.chars)}{message.images > 0 ? ` · ${count(message.images)} image${message.images === 1 ? '' : 's'}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Fold>
    </>
  )
}

/** The whole event of one entry, loaded on demand. */
function EventJson({ session, seq }: { session: string; seq: number }) {
  const [entry, setEntry] = useState<Json | undefined>(undefined)
  useEffect(() => {
    let current = true
    void fetchEvent(session, seq).then((value) => { if (current) setEntry(value) }, (error: unknown) => { if (current) setEntry({ error: error instanceof Error ? error.message : String(error) }) })
    return () => { current = false }
  }, [session, seq])
  return entry === undefined ? <p className={css.note}>Loading…</p> : <JsonView value={entry} />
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
}

/** The session's record and every entry as stored, newest first, each opening to its JSON. */
export function DataSection({ session, overview, entries, more, busy, error, earlier }: DataProps) {
  return (
    <>
      {overview === undefined ? null : (
        <Block title="Session record">
          <JsonView value={overview.session} />
        </Block>
      )}
      <Block title="Entries" note="Every event of the session as the engine stored it. Images and files are references, never bytes.">
        {error === undefined ? null : <p className={css.error}>{error}</p>}
        {[...entries].reverse().map((entry) => (
          <Fold end={<span className={css.faded}>{entry.kind}</span>} key={entry.seq} title={<Mono>#{entry.seq} {entry.type}</Mono>}>
            <EventJson seq={entry.seq} session={session} />
          </Fold>
        ))}
        {entries.length === 0 && error === undefined ? <p className={css.note}>Loading…</p> : null}
        {more ? <button className={css.link} disabled={busy} onClick={earlier} type="button">{busy ? 'Loading…' : 'Load earlier entries'}</button> : null}
      </Block>
    </>
  )
}
