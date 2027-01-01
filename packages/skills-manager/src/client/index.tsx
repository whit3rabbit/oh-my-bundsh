/** Browser entry for @bundsh/skills-manager: mounts Skills in the sidebar and/or Settings. */
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
import { useEffect, useState } from 'react'
import type { EntryLocation } from '../types.ts'
import { apiGet, apiPost } from './api.ts'
import type { ClientContext, DshPrimitives, LayoutService } from './dsh-types.ts'
import { NS, zh, en, ja, es, fr, de, ru, pt, speakWith, type Translate } from './locales.ts'
import { SkillsManagerApp } from './SkillsManagerApp.tsx'
import { ensureStyles } from './styles.ts'

const PANEL_ID = 'bundsh-skills-manager'

function SkillsIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 1.75 13.5 4.8v6.4L8 14.25 2.5 11.2V4.8L8 1.75Z" />
      <path d="M2.5 4.8 8 7.85l5.5-3.05" />
      <path d="M8 7.85v6.4" />
    </svg>
  )
}

export const inject = ['slots', 'locale']

export function apply(ctx: ClientContext): void {
  ensureStyles()
  const ui = primitives as unknown as DshPrimitives
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'bundsh-skills-manager: locale')
  const t = ctx.locale.bind(NS)
  speakWith(t)

  let entryLocation: EntryLocation = 'both'
  let entryLocationDirty = false
  let sidebarSupported = false
  let settingsSupported = false
  let layoutService: LayoutService | undefined
  let offPanel: (() => void) | undefined
  let offRow: (() => void) | undefined
  let offSettings: (() => void) | undefined
  let destroyed = false
  const listeners = new Set<(loc: EntryLocation) => void>()

  const notify = (): void => {
    for (const listener of listeners) listener(entryLocation)
  }

  function PanelWrapper({ t }: { t?: Translate }) {
    const [loc, setLoc] = useState<EntryLocation>(entryLocation)
    useEffect(() => {
      setLoc(entryLocation)
      const cb = (next: EntryLocation) => setLoc(next)
      listeners.add(cb)
      return () => { listeners.delete(cb) }
    }, [])
    return (
      <SkillsManagerApp
        ui={ui}
        t={t}
        entryLocation={loc}
        onLocationChange={next => void setLocation(next)}
      />
    )
  }

  const sync = (): void => {
    if (destroyed) return
    const wantSidebar = entryLocation === 'both' || entryLocation === 'sidebar'
    const wantSettings = entryLocation === 'both' || entryLocation === 'settings'

    if (sidebarSupported && wantSidebar) {
      if (!offPanel) {
        const res = ctx.slots.register(
          { name: 'main', key: PANEL_ID, locale: NS },
          // The framework hands the panel a `t` seat for the locale namespace;
          // a render without one (the tests) reads English.
          (runtime?: { t?: Translate }) => <div className="bsm-main-panel"><PanelWrapper t={runtime?.t} /></div>,
        )
        offPanel = typeof res === 'function' ? res : () => {}
      }
      if (!offRow) {
        const res = ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL_ID, order: 2, label: () => t('title'), locale: NS },
          (props?: { size?: number }) => <SkillsIcon size={props?.size} />,
        )
        offRow = typeof res === 'function' ? res : () => {}
      }
    } else {
      if (layoutService?.panelInfo?.getSnapshot().activePanelId === PANEL_ID) {
        layoutService.selectPanel?.(null)
      }
      if (offRow) { offRow(); offRow = undefined }
      if (offPanel) { offPanel(); offPanel = undefined }
    }

    if (settingsSupported && wantSettings) {
      if (!offSettings) {
        const res = ctx.slots.register(
          { name: 'settings.section', id: PANEL_ID, order: 45, label: () => t('nav'), locale: NS },
          (runtime?: { t?: Translate }) => <PanelWrapper t={runtime?.t} />,
        )
        offSettings = typeof res === 'function' ? res : () => {}
      }
    } else if (offSettings) {
      offSettings()
      offSettings = undefined
    }
  }

  const setLocation = async (next: EntryLocation): Promise<void> => {
    entryLocationDirty = true
    const prev = entryLocation
    entryLocation = next
    sync()
    notify()
    try {
      await apiPost('/entry-location', { location: next })
    } catch {
      entryLocation = prev
      sync()
      notify()
    }
  }

  void apiGet<{ location: EntryLocation }>('/entry-location')
    .then((res) => {
      if (destroyed || entryLocationDirty) return
      if (res.location === 'both' || res.location === 'sidebar' || res.location === 'settings') {
        entryLocation = res.location
        sync()
        notify()
      }
    })
    .catch(() => {})

  ctx.inject?.(['layout'], (scoped) => {
    if (!destroyed) layoutService = scoped.layout
  })

  ctx.slots.inject('sidebar.panellist', () => {
    if (destroyed) return
    sidebarSupported = true
    sync()
    return () => {
      sidebarSupported = false
      sync()
    }
  })

  ctx.slots.inject('settings.section', () => {
    if (destroyed) return
    settingsSupported = true
    sync()
    return () => {
      settingsSupported = false
      sync()
    }
  })

  ctx.effect(() => () => {
    destroyed = true
    listeners.clear()
    offRow?.()
    offPanel?.()
    offSettings?.()
  }, 'bundsh-skills-manager: ui cleanup')
}
