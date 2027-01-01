/** Audio as the speech engine wants it: one channel with 16,000 samples a second. The browser does the decoding. */
import { MAX_FILE_BYTES, MAX_FILE_SECONDS } from '../shared.ts'
import { SpeechError } from './errors.ts'
import { RATE } from './recognizer.ts'

/** How long the browser may take to tell the length of a file. */
const LENGTH_WITHIN = 20_000

/** @param data - a whole audio or video file. It cannot be used afterwards. */
export async function decode(data: ArrayBuffer): Promise<Float32Array<ArrayBuffer>> {
  let audio: AudioBuffer
  try {
    audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data)
  } catch (error) {
    // Also for a video without sound.
    if (error instanceof DOMException && error.name === 'EncodingError') throw new SpeechError('unreadable')
    throw error
  }
  const samples = new Float32Array(audio.length)
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const from = audio.getChannelData(channel)
    for (let at = 0; at < samples.length; at++) samples[at]! += from[at]! / audio.numberOfChannels
  }
  return samples
}

/** Seconds, or undefined if the browser cannot tell. It reads only the start of the file, and the end if it has to. */
function lengthOf(file: Blob, signal: AbortSignal): Promise<number | undefined> {
  return new Promise((resolve) => {
    const media = document.createElement('video')
    const url = URL.createObjectURL(file)
    const end = (seconds: number | undefined): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      media.onloadedmetadata = media.ondurationchange = media.onerror = null
      media.removeAttribute('src')
      media.load()
      URL.revokeObjectURL(url)
      resolve(seconds)
    }
    const stop = (): void => { end(undefined) }
    const timer = setTimeout(stop, LENGTH_WITHIN)
    signal.addEventListener('abort', stop, { once: true })
    const look = (): void => { if (Number.isFinite(media.duration)) end(media.duration) }
    media.onloadedmetadata = () => {
      look()
      // A recording of a browser does not say how long it is. Chrome finds out when it has to go to the end.
      if (media.duration === Infinity) media.currentTime = Number.MAX_SAFE_INTEGER
    }
    media.ondurationchange = look
    media.onerror = stop
    media.preload = 'metadata'
    media.src = url
  })
}

/** Checks the limits before decoding, because that is what needs the memory. */
export async function readMedia(file: Blob, signal: AbortSignal): Promise<Float32Array<ArrayBuffer>> {
  if (file.size > MAX_FILE_BYTES) throw new SpeechError('tooLarge')
  // Without its type, which comes from the name of the file, the browser looks at the content.
  const seconds = await lengthOf(new Blob([file]), signal)
  signal.throwIfAborted()
  if (seconds === undefined) throw new SpeechError('unreadable')
  if (seconds > MAX_FILE_SECONDS) throw new SpeechError('tooLong')
  const data = await file.arrayBuffer()
  signal.throwIfAborted()
  const samples = await decode(data)
  signal.throwIfAborted()
  return samples
}
