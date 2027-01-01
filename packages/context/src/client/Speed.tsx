/** The speed beside the message box: of the reply that arrives, or of the last one. */
import { useEffect, useState } from 'react'
import type { SessionEventSource } from '@deepseek-ai/dsh-api-session-controller/client'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { describe, formatSpeed, Meter, speedOf, type Reading } from '../meter.ts'
import type { Translate } from './locales.ts'
import css from './Speed.module.css'

/** Events arrive many times a second. A number that changed as often could not be read. */
const REFRESH_MS = 500

export interface SpeedInjected {
  /** Undefined when the page does not have the session open. */
  readonly events: SessionEventSource | undefined
  readonly t: Translate
}

function useReading(events: SessionEventSource | undefined): Reading | null {
  const [reading, setReading] = useState<Reading | null>(null)
  useEffect(() => {
    if (events === undefined) return
    const meter = new Meter()
    let timer: ReturnType<typeof setInterval> | undefined
    const show = (): void => { setReading(meter.read(performance.now())) }
    const update = (): void => {
      const wasLive = meter.isLive
      const { last } = meter.read(0)
      meter.update(events.getSnapshot(), performance.now())
      if (meter.isLive) timer ??= setInterval(show, REFRESH_MS)
      else {
        clearInterval(timer)
        timer = undefined
      }
      if (wasLive !== meter.isLive || last !== meter.read(0).last) show()
    }
    update()
    const unsubscribe = events.subscribe(update)
    return () => {
      unsubscribe()
      clearInterval(timer)
      setReading(null)
    }
  }, [events])
  return reading
}

export function Speed({ events, t }: SpeedInjected) {
  const reading = useReading(events)
  if (reading === null || (reading.live === undefined && reading.last === undefined)) return null
  const { live, last } = reading
  const speed = `${live !== undefined || last!.estimated ? '~' : ''}${formatSpeed(live ?? speedOf(last!))}`
  return (
    <Tooltip label={describe(reading, t)} side="top" delayMs={200} maxWidth={320} openOnClick portal>
      <button type="button" className={css.speed} data-bundsh-speed={live === undefined ? 'last' : 'live'}>{speed}<span className={css.unit}> {t('tokensPerSecond')}</span></button>
    </Tooltip>
  )
}
