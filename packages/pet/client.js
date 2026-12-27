// Loaded by the Web UI as it is, so this is plain JavaScript. A pet that shows what all sessions are doing. It draws
// sprite sheets in the format of Codex and Petdex: 8 columns of 192x208 pixels, and a row for each animation.
window.__ModuleLoader__.load({
  id: '@bundsh/pet',
  factory(require) {
    const { createElement, useEffect, useRef } = require('react')

    /** Row, number of frames and length in milliseconds, as Codex plays them. Version 2 adds two rows that we do not use. */
    const ANIMATIONS = {
      'idle': [0, 6, 1100],
      'running-right': [1, 8, 1060],
      'running-left': [2, 8, 1060],
      'waving': [3, 4, 700],
      'jumping': [4, 5, 840],
      'failed': [5, 8, 1220],
      'waiting': [6, 6, 1010],
      'running': [7, 6, 820],
      'review': [8, 6, 1030],
    }
    const WIDTH = 96
    const HEIGHT = 104
    const KEY = 'bundsh-pet'
    const DEFAULT = 'bundled/whale'
    const SOURCES = { bundled: 'Comes with bundsh', petdex: 'From ~/.petdex/pets', codex: 'From ~/.codex/pets' }
    /** The end of a turn and the end of its session's work arrive separately, in no fixed order. */
    const SETTLE = 250

    const CSS = `
      .bundsh-pet { position: fixed; z-index: 1; width: ${WIDTH}px; height: ${HEIGHT}px; padding: 0; border: 0; background: none; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none }
      .bundsh-pet[hidden] { display: none }
      .bundsh-pet:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe); outline-offset: 2px; border-radius: 8px }
      .bundsh-pet i { display: block; width: 100%; height: 100%; background-repeat: no-repeat; image-rendering: pixelated }
      .bundsh-pet b { position: absolute; right: 0; bottom: 88%; max-width: 160px; padding: 3px 9px; border-radius: 10px; font: 500 12px/18px system-ui, sans-serif; white-space: nowrap; color: var(--dsw-alias-label-primary, #1f2a44); background: var(--dsw-alias-bg-layer-1, #fff); box-shadow: 0 1px 6px rgb(0 0 0 / .25) }
      .bundsh-pet b:empty { display: none }
      .bundsh-pet[data-side=left] b { right: auto; left: 0 }`

    /** What the pet remembers in this browser. */
    function createMemory() {
      let value = { pet: DEFAULT, hidden: false }
      try { value = { ...value, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* Not ours, or no storage. */ }
      if (!/^(?:bundled|petdex|codex)\/[a-z\d-]+$/u.test(value.pet)) value.pet = DEFAULT
      const listeners = new Set()
      return {
        get: () => value,
        set(change) {
          value = { ...value, ...change }
          try { localStorage.setItem(KEY, JSON.stringify(value)) } catch { /* It still applies until the page closes. */ }
          for (const listener of [...listeners]) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    /** What to show for the state of all sessions, most urgent first, and the session that it is about. */
    function moodOf(statuses, rows) {
      let failed, running, unread
      for (const [id, status] of statuses) {
        if (status.pendingInteraction) return { name: 'waiting', bubble: 'Needs you', session: id }
        // A child agent or side chat reports to its parent, which has a state of its own.
        const origin = rows[id]?.origin
        if (origin === 'subagent' || origin === 'side') continue
        if (status.completionFailed) failed ??= id
        else if (status.completionUnread) unread ??= id
        if (status.running) running ??= id
      }
      if (failed) return { name: 'review', bubble: 'Failed', session: failed }
      if (running) return { name: 'running', session: running }
      if (unread) return { name: 'review', bubble: 'Done', session: unread }
      return { name: 'idle' }
    }

    /** Draw the pet into `button` until the returned function is called. */
    function start(ctx, memory, button) {
      const sprite = button.appendChild(document.createElement('i'))
      const bubble = button.appendChild(document.createElement('b'))
      const still = matchMedia('(prefers-reduced-motion: reduce)')
      const stops = []
      const settling = new Set()
      const listen = (target, event, handler) => {
        target.addEventListener(event, handler)
        stops.push(() => { target.removeEventListener(event, handler) })
      }

      const status = ctx.uiSession.sessionStatus
      const rows = () => ctx.sessions.list.getSnapshot().byId
      let statuses = status.getSnapshot()
      let mood = moodOf(statuses, rows())
      /** An animation that plays once, over the mood. */
      let once
      let drag
      let frame = 0
      let timer
      let shown
      let height = 9

      // One timer at the speed of the sprite, and none while nobody can see it.
      function play() {
        clearTimeout(timer)
        const { hidden } = memory.get()
        button.hidden = hidden || shown === undefined
        if (button.hidden) return
        if (still.matches) once = undefined
        const [row, frames, length] = ANIMATIONS[drag?.name ?? once ?? mood.name]
        if (frame >= frames) {
          frame = 0
          if (once && !drag) {
            once = undefined
            play()
            return
          }
        }
        sprite.style.backgroundPosition = `${frame / 7 * 100}% ${row / (height - 1) * 100}%`
        if (still.matches || document.hidden) return
        timer = setTimeout(() => { frame += 1; play() }, length / frames)
      }
      function restart() {
        frame = 0
        play()
      }
      function perform(name) {
        if (still.matches || memory.get().hidden || document.hidden) return
        once = name
        restart()
      }

      function describe() {
        const title = mood.session && rows()[mood.session]?.displayTitle
        bubble.textContent = mood.bubble ?? ''
        button.title = mood.session ? `${mood.bubble ?? 'Working'}: ${title ?? 'a session'}` : 'Nothing is running'
        button.setAttribute('aria-label', `Pet. ${button.title}`)
      }

      /** How the last turn of a session ended. The page has its events only while the session is open in it. */
      function endOf(id) {
        const entries = ctx.sessions.binding(id)?.eventSource.getSnapshot().entries ?? []
        const end = entries.findLast(({ event }) => event?.type === 'turn/end')
        if (end) return end.event.data.reason.kind
        return statuses.get(id)?.completionFailed ? 'error' : 'completed'
      }
      function settle(id) {
        const wait = setTimeout(() => {
          settling.delete(wait)
          if (statuses.get(id)?.running || mood.name === 'waiting') return
          const end = endOf(id)
          if (end === 'error') perform('failed')
          // Nothing to celebrate when the user stopped it, or while others still work.
          else if (end === 'completed' && mood.name !== 'running') perform('jumping')
        }, SETTLE)
        settling.add(wait)
      }

      function update() {
        const before = statuses
        statuses = status.getSnapshot()
        const list = rows()
        for (const [id, { running }] of statuses) {
          const origin = list[id]?.origin
          if (before.get(id)?.running && running === false && origin !== 'subagent' && origin !== 'side') settle(id)
        }
        const next = moodOf(statuses, list)
        const changed = next.name !== mood.name
        mood = next
        describe()
        if (!changed) return
        // What happens now matters more than how the last thing ended.
        if (mood.name === 'waiting' || mood.name === 'running') once = undefined
        if (!once && !drag) restart()
      }

      /** Keep the pet on the page, whatever its size is now. */
      function place() {
        // There is room beside the message box in a wide window. In others, start above it, not on its Send button.
        const { right = 20, bottom = innerWidth < 1240 ? 140 : 20 } = memory.get()
        const x = Math.max(0, Math.min(right, innerWidth - WIDTH))
        button.style.right = `${x}px`
        button.style.bottom = `${Math.max(0, Math.min(bottom, innerHeight - HEIGHT - 28))}px`
        button.dataset.side = x > innerWidth / 2 ? 'left' : 'right'
      }

      function load() {
        const { pet, hidden } = memory.get()
        if (hidden || pet === shown) {
          play()
          return
        }
        const image = new Image()
        image.onload = () => {
          if (memory.get().pet !== pet) return
          shown = pet
          height = Math.round(image.naturalHeight / 208)
          sprite.style.backgroundImage = `url("${image.src}")`
          sprite.style.backgroundSize = `800% ${height * 100}%`
          perform('waving')
          play()
        }
        // The user removed it, for example with `petdex`.
        image.onerror = () => { if (memory.get().pet === pet && pet !== DEFAULT) memory.set({ pet: DEFAULT }) }
        image.src = `/bundsh-pet/${pet}`
      }

      listen(button, 'pointerenter', () => { if (mood.name === 'idle' && !once && !drag) perform('waving') })
      listen(button, 'pointerdown', (event) => {
        if (event.button !== 0) return
        const box = button.getBoundingClientRect()
        drag = { x: event.clientX, y: event.clientY, last: event.clientX, right: innerWidth - box.right, bottom: innerHeight - box.bottom }
        button.setPointerCapture(event.pointerId)
      })
      listen(button, 'pointermove', (event) => {
        if (!drag) return
        const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y]
        // A click is never perfectly still.
        if (!drag.name && Math.hypot(dx, dy) < 5) return
        const step = event.clientX - drag.last
        const name = step > 0 ? 'running-right' : step < 0 ? 'running-left' : drag.name ?? 'running-right'
        drag.last = event.clientX
        drag.to = { right: drag.right - dx, bottom: drag.bottom - dy }
        Object.assign(button.style, { right: `${drag.to.right}px`, bottom: `${drag.to.bottom}px` })
        if (name === drag.name) return
        drag.name = name
        restart()
      })
      let dragged = false
      const drop = () => {
        const to = drag?.to
        dragged = to !== undefined
        drag = undefined
        if (!to) return
        // Where it could be put, not where the pointer went.
        memory.set({ right: Math.max(0, Math.min(to.right, innerWidth - WIDTH)), bottom: Math.max(0, Math.min(to.bottom, innerHeight - HEIGHT - 28)) })
        restart()
      }
      listen(button, 'pointerup', drop)
      listen(button, 'pointercancel', drop)
      listen(button, 'click', () => {
        // The browser reports the end of a drag as a click too.
        if (dragged) {
          dragged = false
          return
        }
        if (mood.session) ctx.uiWorkspace.openSession(ctx.sessions.subagentAddress(mood.session) ?? mood.session)
        else perform('waving')
      })
      listen(window, 'resize', place)
      listen(document, 'visibilitychange', play)
      listen(still, 'change', restart)
      stops.push(status.subscribe(update), memory.subscribe(() => { place(); load() }))

      describe()
      place()
      load()
      return () => {
        clearTimeout(timer)
        for (const wait of settling) clearTimeout(wait)
        for (const stop of stops) stop()
        shown = undefined
        button.replaceChildren()
      }
    }

    function apply(ctx) {
      const memory = createMemory()
      ctx.effect(() => {
        const style = document.head.appendChild(document.createElement('style'))
        style.textContent = CSS
        return () => { style.remove() }
      }, 'bundsh-pet: style')

      ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'bundsh-pet', order: 90 }, () => {
        const button = useRef(null)
        useEffect(() => start(ctx, memory, button.current), [])
        return createElement('button', { ref: button, type: 'button', className: 'bundsh-pet', hidden: true })
      }))

      ctx.commandUi.register({
        name: 'pet',
        label: () => 'Pet',
        description: () => 'Choose, show or hide the pet',
        available: () => true,
        ui: {
          kind: 'popupSelect',
          searchLabels: () => ({ placeholder: 'Choose a pet', empty: 'No pets found', noResults: 'No pet has that name' }),
          async options(_session, signal) {
            const answer = await fetch('/bundsh-pet/list', { signal })
            if (!answer.ok) throw new Error('The pets could not be listed.')
            const { pet, hidden } = memory.get()
            return [
              hidden ? { id: 'show', label: 'Show the pet' } : { id: 'hide', label: 'Hide the pet' },
              ...(await answer.json()).map(({ id, source, name }) => ({ id: `${source}/${id}`, label: name, detail: SOURCES[source], active: `${source}/${id}` === pet }))
                // The list scrolls to the chosen one, which must not hide the row above.
                .sort((a, b) => b.active - a.active),
            ]
          },
          onSelect({ id }) {
            if (id === 'show' || id === 'hide') memory.set({ hidden: id === 'hide' })
            else memory.set({ pet: id, hidden: false })
          },
        },
      })
    }

    return { inject: ['slots', 'commandUi', 'sessions', 'uiSession', 'uiSession:sessionStatus', 'uiWorkspace'], apply }
  },
})
