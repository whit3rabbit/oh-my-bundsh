/** Plays a film on a small canvas, and stops whenever nobody needs it. The cost is in each new frame of the window, not in its size, so the rate is what counts. */
import type { Motion } from '../background.ts'

export interface Film {
  /** Without it, the film has no end. */
  frames?: number
  fps: number
  draw(frame: number): void
  /** Frees the frames. */
  close(): void
}

/** What plays without end draws at half the rate. That takes a quarter of the work for the graphics process. */
export const LOOP_FPS = 12
/** How long an effect moves if it plays once. */
export const EFFECT_SECONDS = 8
export const IDLE = 60_000
const SIGNS = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const

/** Plays until the returned function is called. `open` is called again when the film goes on after a pause, because its frames were freed. */
export function play(open: () => Promise<Film>, motion: Motion): () => void {
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let film: Film | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let opening = false
  let ended = false
  let finished = false
  let listening = false
  /** Where the film is, in frames. */
  let at = 0
  let seen = performance.now()

  const attachSigns = (): void => {
    if (listening || ended || finished) return
    listening = true
    for (const name of SIGNS) addEventListener(name, sign, { passive: true, capture: true })
  }
  const detachSigns = (): void => {
    if (!listening) return
    listening = false
    for (const name of SIGNS) removeEventListener(name, sign, { capture: true })
  }
  const pause = (): void => {
    clearInterval(timer)
    timer = undefined
    film?.close()
    film = undefined
  }
  const run = async (): Promise<void> => {
    if (ended || finished || film || opening || document.hidden) return
    opening = true
    const opened = await open().catch(() => undefined)
    opening = false
    if (!opened) return
    if (ended || document.hidden) return opened.close()
    film = opened
    const last = (opened.frames ?? EFFECT_SECONDS * opened.fps) - 1
    const frameOf = (value: number): number => Math.floor(opened.frames ? ((value % opened.frames) + opened.frames) % opened.frames : value)
    if (motion === 'still' || calm.matches) {
      // The first and last frame of a film are often empty.
      opened.draw(Math.floor(last / 2))
      finished = true
      detachSigns()
      return pause()
    }
    opened.draw(frameOf(at))
    let before = performance.now()
    timer = setInterval(() => {
      const now = performance.now()
      if (now - seen > IDLE) return pause()
      at += (now - before) / 1000 * opened.fps
      before = now
      if (motion === 'once' && at >= last) {
        at = last
        opened.draw(last)
        finished = true
        detachSigns()
        return pause()
      }
      opened.draw(frameOf(at))
    }, 1000 / (motion === 'loop' ? Math.min(LOOP_FPS, opened.fps) : opened.fps))
  }

  const sign = (): void => {
    seen = performance.now()
    if (!film) void run()
  }
  const visibility = (): void => {
    if (document.hidden) pause()
    else sign()
  }
  const calmer = (): void => {
    pause()
    finished = false
    attachSigns()
    void run()
  }
  attachSigns()
  document.addEventListener('visibilitychange', visibility)
  calm.addEventListener('change', calmer)
  void run()
  return () => {
    ended = true
    pause()
    detachSigns()
    document.removeEventListener('visibilitychange', visibility)
    calm.removeEventListener('change', calmer)
  }
}
