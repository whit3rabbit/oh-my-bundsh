/**
 * What the two halves say to each other. The host summarizes a session's event log into small entries, and the page
 * builds the trace from those it has loaded, so that the trace grows as earlier pages arrive.
 */

export const INFO_ROUTE = '/api/bundsh-session-info'

/** How many entries one page holds at most. */
export const PAGE_MAX = 200

/** How many characters of a message an entry keeps. */
export const PREVIEW_CHARS = 160

/**
 * The tokens of one model reply, as the provider counted them. The three input counts do not overlap, and the output
 * includes the reasoning.
 */
export interface Usage {
  /** What was sent that the provider had not cached. */
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  reasoning: number | null
}

export const NO_USAGE: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: null }

/** What model calls cost in US dollars, and how many of them are not in it, because their price or tokens are not known. */
export interface Cost { usd: number; unknown: number }
export const NO_COST: Cost = { usd: 0, unknown: 0 }

/** In US dollars for a million tokens. A cache price is null when it is the same as for input. */
export interface OwnPrice { input: number; output: number; cacheRead: number | null; cacheWrite: number | null }
export interface Price extends OwnPrice {
  /** What counts instead once the input of a call is larger than `size` tokens, smallest first. */
  larger: readonly (OwnPrice & { size: number })[]
  /** `own` when the user typed it. */
  from: 'list' | 'own'
}
/** What a model can do: its context, and `r` for reasoning, `i` for images, `a` for Anthropic's adaptive thinking. */
export type Facts = readonly [contextWindow: number, flags: string]
/** What is known about a model at one address. Nothing is left out as if it were zero. */
export interface About { price?: Pick<OwnPrice, 'input' | 'output'>; facts?: Facts }
/**
 * The list for other plugins, as the service `bundshModelList`. `packages/providers` describes the part it uses, because
 * plugins may not import each other.
 */
export interface ModelListService {
  /** Contacts nothing. Without an address the name decides whose prices count. */
  about(provider: string, address: string | undefined, models: readonly string[]): Record<string, About>
  /** Fetches a newer list if this one is older than a day. Only for a click of the user. Never rejects. */
  refresh(): Promise<void>
}
/** What Settings > Prices shows. */
export interface PriceStatus {
  date: string
  /** False for the list that ships with bundsh. */
  fetched: boolean
  models: number
  /** Whether looking at a session may fetch a newer list. */
  auto: boolean
  busy: boolean
  error: string | null
  own: readonly (OwnPrice & { model: string })[]
}

/** Everything a request sent: its fresh input, what it wrote to the cache and what it read from it. */
export function contextOf(usage: Pick<Usage, 'input' | 'cacheRead' | 'cacheWrite'>): number {
  return usage.input + usage.cacheRead + usage.cacheWrite
}

interface Base { seq: number; time: number; /** The engine's own name of the event. */ type: string }

export interface TurnStartEntry extends Base { kind: 'turn-start'; turn: number }
export interface TurnEndEntry extends Base { kind: 'turn-end'; turn: number; reason: string; failed: boolean }
export interface InputEntry extends Base {
  kind: 'input'
  /** False for a notice the engine added to the context, such as a file that changed. */
  fromUser: boolean
  preview: string
  chars: number
  images: number
}
export interface ModelEntry extends Base {
  kind: 'model'
  turn: number
  step: number
  provider: string
  model: string
  /** From the step's start to the reply. Null when that start is not in the loaded entries. */
  durationMs: number | null
  firstTokenMs: number | null
  usage: Usage
  /** In US dollars, estimated. Null when it is not known. */
  cost: number | null
  stopReason: string
  error: string | null
  textChars: number
  thinkingChars: number
  calls: readonly { id: string; name: string; bytes: number }[]
  preview: string
  /** A stream that failed and was tried again, so that the reply came from a later one. */
  attempt: boolean
}
export interface ToolCallEntry extends Base { kind: 'tool-call'; callId: string; name: string; bytes: number }
export interface ToolResultEntry extends Base {
  kind: 'tool-result'
  callId: string
  name: string
  /** Null when the call is not in the loaded entries. */
  durationMs: number | null
  /** The size of the call's arguments, when the call is in the loaded entries. */
  argumentBytes: number | null
  isError: boolean
  error: string | null
  chars: number
  images: number
  preview: string
}
/** A call that a program made to a tool inside a tool call. */
export interface SubCallEntry extends Base { kind: 'sub-call'; callId: string; parent: string; name: string }
export interface SubResultEntry extends Base {
  kind: 'sub-result'
  callId: string
  name: string
  durationMs: number | null
  isError: boolean
  error: string | null
}
export interface PromptEntry extends Base {
  kind: 'prompt'
  /** Sections this message set, and sections it took away. */
  set: readonly string[]
  retired: readonly string[]
  contentChars: number
}
export interface ToolsEntry extends Base { kind: 'tools'; added: readonly string[]; removed: readonly string[] }
export interface CompactionEntry extends Base {
  kind: 'compaction'
  shadowedTokens: number
  /** What writing the summary used, with the requests that failed first. */
  usage: Usage
  cost: number | null
}
export interface RetryEntry extends Base { kind: 'retry'; retry: number }
export interface OtherEntry extends Base { kind: 'other' }

/**
 * One event of the log, summarized. Nothing here holds a whole message: an entry with all of it is a call of its own
 * (`event`).
 */
export type Entry =
  | TurnStartEntry | TurnEndEntry | InputEntry | ModelEntry | ToolCallEntry | ToolResultEntry | SubCallEntry | SubResultEntry
  | PromptEntry | ToolsEntry | CompactionEntry | RetryEntry | OtherEntry

/** A page of a session's entries, oldest first. `more` while entries remain on the side it was read towards. */
export interface Page { entries: readonly Entry[]; more: boolean }

/** What a marker row says happened between the calls. */
export type Marker =
  | { kind: 'compaction'; shadowedTokens: number; usage: Usage; cost: number | null }
  | { kind: 'prompt'; set: readonly string[]; retired: readonly string[]; chars: number }
  | { kind: 'tools'; added: readonly string[]; removed: readonly string[] }
  | { kind: 'retry'; retry: number }
  | { kind: 'input'; preview: string }
  | { kind: 'other'; type: string }

/** One row of a run. `start` and `end` are times in milliseconds. */
export type Span =
  | { kind: 'model'; key: string; entry: number; start: number; end: number; firstToken: number | null; data: ModelEntry }
  | { kind: 'tool'; key: string; entry: number; start: number; end: number; data: ToolResultEntry }
  | { kind: 'sub'; key: string; entry: number; start: number; end: number; data: SubResultEntry }
  | {
    /** A call with no result in the loaded entries: still running, or the run stopped before it answered. */
    kind: 'waiting'
    key: string
    entry: number
    start: number
    end: number
    name: string
    callId: string
    sub: boolean
  }
  | { kind: 'marker'; key: string; entry: number; at: number; marker: Marker }

/** Sums over a run or the whole trace. */
export interface Totals { modelCalls: number; toolCalls: number; errors: number; usage: Usage; cost: Cost }

export const NO_TOTALS: Totals = { modelCalls: 0, toolCalls: 0, errors: 0, usage: NO_USAGE, cost: NO_COST }

/** A turn and the work it started. */
export interface Run {
  /** The entry that started it, or null when that is not in the loaded entries. */
  entry: number | null
  turn: number | null
  /** The input that started it, cut for display. */
  input: string | null
  start: number
  end: number
  /** False while the turn is still open in the loaded entries. */
  ended: boolean
  /** Why the engine ended the turn, when it did. */
  reason: string | null
  /** The turn ended by an error, a refusal or a stop. */
  failed: boolean
  spans: readonly Span[]
  totals: Totals
}

/** One model call's whole input, for the chart, and the compaction before it, if any. */
export interface Request { entry: number; context: number; cacheRead: number; cacheWrite: number; after: 'compaction' | null; error: boolean }

export interface Trace { runs: readonly Run[]; totals: Totals; requests: readonly Request[] }

/** A named part of the system prompt. */
export interface PromptSection { name: string; text: string }

/** A tool as the model sees it declared. */
export interface PromptTool { name: string; description: string; parameters: unknown; deferred: boolean }

/** The system prompt and the tools the model has now. */
export interface Prompt {
  /** Text of the system messages that belongs to no named section. */
  content: string
  sections: readonly PromptSection[]
  tools: readonly PromptTool[]
}

/** One message of the context with its size. */
export interface ContextMessage { role: 'system' | 'developer' | 'user' | 'assistant' | 'tool'; chars: number; images: number; tool: string | null }

export interface LastRequest { at: number; model: string; usage: Usage }

/** What the next request sends. */
export interface Context {
  messages: readonly ContextMessage[]
  last: LastRequest | null
  /** How many entries the context is built from. */
  count: number
  /** The entry the context starts at, when a compaction moved it there. */
  startsAt: number | null
}

export interface Detail { prompt: Prompt; context: Context }

/** One model's usage over the whole session. */
export interface ModelUsage {
  model: string
  calls: number
  usage: Usage
  cost: Cost
  /** Null when it is not known. */
  price: Price | null
}

/** A session the session started: a subagent. */
export interface Child { id: string; name: string; mode: string; state: string | null }

/** The engine's own process, which runs every session. */
export interface Process { pid: number; runtime: string; uptimeMs: number; memory: number }

export interface Overview {
  session: {
    id: string
    createdAt: number
    cwd: string | null
    parent: string | null
    origin: string | null
    preset: string | null
    entries: number
    model: string | null
    provider: string | null
    effort: string | null
    contextWindow: number | null
  }
  /** `idle` or `running`, as the engine has it now. Null when the session has no agent. */
  state: string | null
  /** How many turns the whole log holds. */
  turns: number
  /** Over the whole log. */
  totals: Totals
  children: readonly Child[]
  models: readonly ModelUsage[]
  /** The day of the price list. */
  pricesFrom: string
  process: Process
}

/** A whole event, as JSON. */
export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json }

/** How many requests one answer holds at most, the newest. Its figures count all of them. */
export const REQUESTS_MAX = 1_000

/**
 * One request or connection of bundsh itself. This and the next two are the part of the optional service
 * `bundshNetwork` that is used here. `packages/network/src/shared.ts` describes them; plugins may not import each other.
 */
export interface NetworkEvent {
  /** Unique only together with `at`, because it starts again with the engine. */
  id: number
  at: number
  session?: string
  parents?: string[]
  protocol: string
  method?: string
  host?: string
  address?: string
  port?: number
  first?: true
  tls?: { version?: string; cipher?: string; sni?: string }
  state: 'open' | 'done' | 'failed'
  status?: number
  error?: string
  ms?: number
  sent?: number
  received?: number
}

interface Body { text?: string; bytes: number; cut?: true }

/** What is inside a request, with keys and tokens masked. */
export interface Inside {
  method: string
  url: string
  requestHeaders: [string, string][]
  responseHeaders?: [string, string][]
  sent?: Body
  received?: Body
}

export interface NetworkService {
  events(session: string): Promise<NetworkEvent[]>
  revision(session: string): number
  inside(id: number, at: number): Promise<Inside | undefined>
}

/** What went to and came from one host. A size is null when none of its requests reported any. */
export interface HostUse { host: string; requests: number; failed: number; sent: number | null; received: number | null; first: boolean }

/** A session's requests, with those of its subagents. */
export interface Network {
  /** Oldest first. */
  events: readonly NetworkEvent[]
  /** Over all of them, and so are the hosts, those that sent the most first. */
  requests: number
  failed: number
  sent: number
  received: number
  hosts: readonly HostUse[]
}

/** What the page polls while it is on screen: how long the log is now, and whether the session is at work. */
export interface State {
  seq: number
  state: string | null
  /** Moves with the session's requests. Null when the network plugin is off. */
  network: number | null
}
