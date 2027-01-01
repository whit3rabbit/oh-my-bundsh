/**
 * How loud the last seconds were. It changes the picture itself, because React would be busy 20 times a second.
 * Derived from the voice input of https://github.com/whit3rabbit/dsh-bun (MIT, see THIRD-PARTY-NOTICES.md).
 */
import { useEffect, useRef } from 'react'
import css from './SpeechInput.module.css'

const BARS = 80
const EVERY_MS = 50
/** For a user who asked for less motion: it still shows that the microphone hears something. */
const CALM_MS = 1000

export function Waveform({ level, label }: { readonly level: () => number; readonly label: string }) {
  const svg = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const bars = Array.from(svg.current!.querySelectorAll('line'))
    const levels = bars.map(() => 0)
    const every = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? CALM_MS : EVERY_MS
    let frame: number
    let last = -Infinity
    const draw = (now: number): void => {
      if (now - last >= every) {
        last = now
        levels.shift()
        levels.push(level())
        for (const [at, bar] of bars.entries()) {
          const height = 1 + Math.min(1, levels[at]! * 5) * 17
          bar.setAttribute('y1', String(20 - height))
          bar.setAttribute('y2', String(20 + height))
        }
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(frame) }
  }, [level])
  return (
    <svg ref={svg} className={css.waveform} viewBox={`0 0 ${BARS * 8} 40`} preserveAspectRatio="none" role="img" aria-label={label}>
      {Array.from({ length: BARS }, (_, at) => (
        <line key={at} x1={at * 8 + 4} x2={at * 8 + 4} y1="19" y2="21" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity={0.25 + at / 120} />
      ))}
    </svg>
  )
}
