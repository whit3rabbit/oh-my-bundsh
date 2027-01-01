/** What the engine half and the browser half both need. */
import { MODELS } from './models.generated.ts'

export { MODELS }

export const SPEECH_NS = 'bundsh-speech'
export const ROUTE = '/bundsh-speech'
/** Every request that changes something carries it. Another site cannot send it. */
export const HEADER = 'x-bundsh-speech'

/** The parts of the speech engine that every language needs. They are in this package. */
export const ASSETS = ['tinyasr.wasm', 'silero_vad.onnx.gz', 'tinypar.tpar.gz'] as const

export const MAX_RECORDING_SECONDS = 10 * 60
/** A browser unpacks the whole file at once. Chrome needs up to 2.5 GB of memory for 30 minutes, and 7 GB for an hour. */
export const MAX_FILE_SECONDS = 30 * 60
export const MAX_FILE_BYTES = 200 * 1024 * 1024

export interface ModelState {
  /** `included` came with bundsh and cannot be removed. */
  readonly state: 'included' | 'installed' | 'missing'
  /** Bytes received, while it is downloaded. */
  readonly received?: number
  /** Why the last download failed. */
  readonly error?: string
}

export interface SpeechState {
  /** Where a download comes from, such as `huggingface.co`. */
  readonly host: string
  /** The language that the user chose. Empty is that of the page. */
  readonly language: string
  readonly models: Readonly<Record<string, ModelState>>
}

/** What a page says about a file of the agent. An error is a kind of client/errors.ts, one of broker.ts, or a sentence. */
export type Answer = { readonly text: string } | { readonly error: string }

/** The model for a language tag, or undefined if there is none. */
export function modelOf(language: string): string | undefined {
  return Object.keys(MODELS).find(id => Object.hasOwn(MODELS[id]!.languages, language))
}

/** The language to start with, from the one of the page. The page says `zh` for Chinese in simplified characters. */
export function languageOf(locale: string): string {
  const short = locale.split('-')[0]!
  return short === 'zh' ? 'zh-Hans' : modelOf(short) === undefined ? 'en' : short
}

export const megabytes = (bytes: number): number => Math.round(bytes / 1_000_000)
