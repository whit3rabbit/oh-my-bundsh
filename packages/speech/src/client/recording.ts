/**
 * The microphone. It is opened only by `start()`, and released by `stop()`, `dispose()` and every error.
 * Derived from the voice input of https://github.com/whit3rabbit/dsh-bun (MIT, see THIRD-PARTY-NOTICES.md).
 */
import { decode } from './audio.ts'
import { SpeechError } from './errors.ts'

export class Recording {
  #stream: MediaStream | undefined
  #recorder: MediaRecorder | undefined
  #context: AudioContext | undefined
  #analyser: AnalyserNode | undefined
  readonly #samples = new Float32Array(256)
  #chunks: Blob[] = []
  readonly #lifetime = new AbortController()

  /** Asks the user for the microphone, if the browser does not know the answer yet, and records. */
  async start(onError: (error: SpeechError) => void): Promise<void> {
    const { signal } = this.#lifetime
    const devices = (navigator as Partial<Navigator>).mediaDevices
    if (devices === undefined) throw new SpeechError(window.isSecureContext ? 'unavailable' : 'insecure')
    if (typeof MediaRecorder === 'undefined') throw new SpeechError('unavailable')
    let stream: MediaStream
    try {
      stream = await devices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (error) {
      if (!(error instanceof DOMException)) throw error
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError') throw new SpeechError('permission')
      // NotReadableError: another program has it, or the system refuses.
      if (['NotFoundError', 'OverconstrainedError', 'NotReadableError', 'AbortError'].includes(error.name)) throw new SpeechError('deviceMissing')
      throw error
    }
    this.#stream = stream
    try {
      // The user may have cancelled while the browser was asking.
      signal.throwIfAborted()
      const interrupted = (): void => {
        if (signal.aborted) return
        this.dispose()
        onError(new SpeechError('interrupted'))
      }
      this.#context = new AudioContext()
      this.#analyser = this.#context.createAnalyser()
      this.#analyser.fftSize = this.#samples.length
      this.#context.createMediaStreamSource(stream).connect(this.#analyser)
      for (const track of stream.getTracks()) track.addEventListener('ended', interrupted, { signal })
      const recorder = new MediaRecorder(stream)
      recorder.ondataavailable = ({ data }) => { if (!signal.aborted && data.size > 0) this.#chunks.push(data) }
      recorder.onerror = interrupted
      recorder.start()
      this.#recorder = recorder
    } catch (error) {
      this.dispose()
      throw error
    }
  }

  /** How loud it is now, from 0 to 1. */
  level(): number {
    if (this.#analyser === undefined) return 0
    this.#analyser.getFloatTimeDomainData(this.#samples)
    return Math.sqrt(this.#samples.reduce((sum, sample) => sum + sample * sample, 0) / this.#samples.length)
  }

  /** Ends the recording and returns it. */
  async stop(): Promise<Float32Array<ArrayBuffer>> {
    const recorder = this.#recorder
    try {
      if (recorder?.state !== 'recording') throw new SpeechError('empty')
      await new Promise<void>((resolve, reject) => {
        recorder.onstop = () => { resolve() }
        recorder.onerror = () => { reject(new SpeechError('interrupted')) }
        recorder.stop()
      })
      this.#lifetime.signal.throwIfAborted()
      const blob = new Blob(this.#chunks, { type: recorder.mimeType })
      if (blob.size === 0) throw new SpeechError('empty')
      // The microphone is off before the text is there.
      this.dispose()
      return await decode(await blob.arrayBuffer())
    } finally { this.dispose() }
  }

  dispose(): void {
    this.#lifetime.abort()
    if (this.#recorder?.state === 'recording') this.#recorder.stop()
    for (const track of this.#stream?.getTracks() ?? []) track.stop()
    if (this.#context !== undefined && this.#context.state !== 'closed') this.#context.close().catch(() => {})
    this.#stream = this.#context = this.#analyser = this.#recorder = undefined
    this.#chunks = []
  }
}
