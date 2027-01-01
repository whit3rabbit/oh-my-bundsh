/** Runs the speech engine beside the page, which would otherwise stand still meanwhile. One request at a time. */
import { Recognizer } from './recognizer.ts'

/** The files as they are stored, all but the module compressed. */
export type Request =
  | { kind: 'start'; module: ArrayBuffer; vad: ArrayBuffer; paragraphs: ArrayBuffer }
  | { kind: 'load'; model: ArrayBuffer }
  /** `language` is the speech engine's own name for it. */
  | { kind: 'transcribe'; samples: Float32Array<ArrayBuffer>; language: string }
export type Reply = { done: number } | { text: string } | { error: string }

const scope = globalThis as unknown as { onmessage: ((event: MessageEvent<Request>) => void) | null; postMessage(reply: Reply): void }

async function unpack(data: ArrayBuffer): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

let recognizer: Recognizer | undefined

async function answer(request: Request): Promise<string> {
  if (request.kind === 'start') {
    const [module, vad, paragraphs] = await Promise.all([WebAssembly.compile(request.module), unpack(request.vad), unpack(request.paragraphs)])
    recognizer = new Recognizer({ module, vad, paragraphs })
    return ''
  }
  if (recognizer === undefined) throw new Error('The worker was not started.')
  if (request.kind === 'load') {
    recognizer.load(await unpack(request.model))
    return ''
  }
  return recognizer.transcribe(request.samples, request.language, (done) => { scope.postMessage({ done }) })
}

scope.onmessage = ({ data }) => {
  answer(data).then(
    (text) => { scope.postMessage({ text }) },
    (error: unknown) => { scope.postMessage({ error: error instanceof Error ? error.message : String(error) }) },
  )
}
