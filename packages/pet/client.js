// Loaded by the Web UI as it is, so this is plain JavaScript. A pet that shows what all sessions are doing. It draws
// sprite sheets in the format of Codex and Petdex: 8 columns of 192x208 pixels, and a row for each animation.
window.__ModuleLoader__.load({
  id: '@bundsh/pet',
  factory(require) {
    const { createElement: h, useEffect, useRef, useState, useSyncExternalStore } = require('react')
    const { Button, Input } = require('@deepseek-ai/dsh-client-ui-primitives')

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
    const SOURCES = { bundled: 'Comes with bundsh', downloaded: 'Downloaded from Petdex', petdex: 'From ~/.petdex/pets', codex: 'From ~/.codex/pets' }
    /** The end of a turn and the end of its session's work arrive separately, in no fixed order. */
    const SETTLE = 250

    const CSS = `
      .bundsh-pet { position: fixed; z-index: 1; width: ${WIDTH}px; height: ${HEIGHT}px; padding: 0; border: 0; background: none; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none }
      .bundsh-pet[hidden] { display: none }
      .bundsh-pet:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4d6bfe); outline-offset: 2px; border-radius: 8px }
      .bundsh-pet i { display: block; width: 100%; height: 100%; background-repeat: no-repeat; image-rendering: pixelated }
      .bundsh-pet b { position: absolute; left: 50%; bottom: calc(100% + 8px); transform: translateX(-50%); padding: 4px 11px; border: 1.5px solid var(--dsw-alias-label-primary, #1f2a44); border-radius: 14px; font: 600 12px/18px system-ui, sans-serif; white-space: nowrap; color: var(--dsw-alias-label-primary, #1f2a44); background: var(--dsw-alias-bg-layer-1, #fff) }
      .bundsh-pet b::after { content: ''; position: absolute; left: 50%; bottom: -6px; width: 9px; height: 9px; border: solid var(--dsw-alias-label-primary, #1f2a44); border-width: 0 1.5px 1.5px 0; background: inherit; transform: translateX(-50%) rotate(45deg) skew(12deg, 12deg) }
      .bundsh-pet b:empty { display: none }
      .bundsh-pets { display: flex; flex-direction: column; gap: 12px; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px }
      .bundsh-pets :is(h2, h3, p, ul) { margin: 0; padding: 0 }
      .bundsh-pets h2 { font-size: 18px; line-height: 26px }
      .bundsh-pets h3 { margin-top: 12px; font-size: 14px }
      .bundsh-pets :is(p, small) { color: var(--dsw-alias-label-secondary) }
      .bundsh-pets [role=alert] { color: var(--dsw-alias-state-error-primary, #d33) }
      .bundsh-pets ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 8px; list-style: none }
      .bundsh-pets li { display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; padding: 10px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; text-align: center }
      .bundsh-pets li[data-chosen=true] { border-color: var(--dsw-alias-brand-primary, #4d6bfe) }
      .bundsh-pets li > :is(strong, small) { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
      .bundsh-pets :is(canvas, img) { width: 72px; height: 78px; object-fit: cover; object-position: 0 0 }
      .bundsh-pets li:hover img { animation: bundsh-pet 1.1s steps(6) infinite }
      .bundsh-pets div { display: flex; flex-wrap: wrap; align-items: center; gap: 8px }
      .bundsh-pets li > div { justify-content: center }
      @keyframes bundsh-pet { to { object-position: 120% 0 } }
      @media (prefers-reduced-motion: reduce) { .bundsh-pets li:hover img { animation: none } }`

    /** What the pet remembers in this browser. */
    function createMemory() {
      let value = { pet: DEFAULT, hidden: false }
      try { value = { ...value, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { /* Not ours, or no storage. */ }
      if (!/^(?:bundled|downloaded|petdex|codex)\/[a-z\d-]+$/u.test(value.pet)) value.pet = DEFAULT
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

    /** How much of a cell is empty above the pet while it has something to say, from 0 to 1. Every pet has another height. */
    function emptyAbove(image) {
      const pen = Object.assign(document.createElement('canvas'), { width: 48, height: 52 }).getContext('2d', { willReadFrequently: true })
      if (!pen) return 0
      for (const name of ['waiting', 'review']) pen.drawImage(image, 0, ANIMATIONS[name][0] * 208, 192, 208, 0, 0, 48, 52)
      const { data } = pen.getImageData(0, 0, 48, 52)
      const first = data.findIndex((value, at) => at % 4 === 3 && value > 100)
      return first < 0 ? 0 : Math.floor(first / 4 / 48) / 52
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
        const saved = memory.get()
        const right = Number.isFinite(saved.right) ? saved.right : 20
        const bottom = Number.isFinite(saved.bottom) ? saved.bottom : (innerWidth < 1240 ? 140 : 20)
        button.style.right = `${Math.max(0, Math.min(right, innerWidth - WIDTH))}px`
        button.style.bottom = `${Math.max(0, Math.min(bottom, innerHeight - HEIGHT - 28))}px`
      }

      let stopped = false
      function load() {
        const { pet, hidden } = memory.get()
        if (stopped) return
        if (hidden || pet === shown) {
          play()
          return
        }
        const image = new Image()
        image.onload = () => {
          if (stopped || memory.get().pet !== pet) return
          shown = pet
          height = Math.max(2, Math.round(image.naturalHeight / 208))
          sprite.style.backgroundImage = `url("${image.src}")`
          sprite.style.backgroundSize = `800% ${height * 100}%`
          bubble.style.marginBottom = `${-Math.round(emptyAbove(image) * HEIGHT)}px`
          perform('waving')
          play()
        }
        // The user removed it, for example with `petdex`.
        image.onerror = () => { if (!stopped && memory.get().pet === pet && pet !== DEFAULT) memory.set({ pet: DEFAULT }) }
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
      const drop = (event) => {
        const to = drag?.to
        dragged = event.type === 'pointerup' && to !== undefined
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
        stopped = true
        clearTimeout(timer)
        for (const wait of settling) clearTimeout(wait)
        for (const stop of stops) stop()
        shown = undefined
        button.replaceChildren()
      }
    }

    /** Ask our half in the engine. It goes online only for `online/...`, and only while Petdex is connected. */
    async function ask(path, options) {
      const answer = await fetch(`/bundsh-pet/${path}`, options)
      const value = await answer.json().catch(() => undefined)
      if (!answer.ok || value === undefined) throw new Error(value?.error ?? 'bundsh did not answer.')
      return value
    }
    const post = path => ask(`online/${path}`, { method: 'POST', headers: { 'x-bundsh-pet': '1' } })

    /** The first frame of a pet on this computer. A whole sheet takes 11 MB of memory, so it is not kept. */
    function Face({ pet }) {
      const canvas = useRef(null)
      useEffect(() => {
        let gone = false
        const controller = new AbortController()
        void (async () => {
          const response = await fetch(`/bundsh-pet/${pet}`, { signal: controller.signal })
          if (!response.ok) return
          const sheet = await response.blob()
          const picture = await createImageBitmap(sheet, 0, 0, 192, 208)
          try {
            if (!gone) canvas.current?.getContext('2d')?.drawImage(picture, 0, 0)
          } finally {
            picture.close()
          }
        })().catch(() => { /* The name is there. */ })
        return () => {
          gone = true
          controller.abort()
        }
      }, [pet])
      return h('canvas', { ref: canvas, width: 192, height: 208, 'aria-hidden': true })
    }

    function Settings({ memory }) {
      const { pet: chosen, hidden } = useSyncExternalStore(memory.subscribe, memory.get)
      const [pets, setPets] = useState([])
      const [connected, setConnected] = useState()
      const [query, setQuery] = useState('')
      const [found, setFound] = useState()
      const [busy, setBusy] = useState()
      const [problem, setProblem] = useState()
      const fail = (error) => { if (error.name !== 'AbortError') setProblem(error.message) }
      const refresh = async () => { setPets(await ask('list')) }

      useEffect(() => {
        refresh().catch(fail)
        ask('online/state').then(state => { setConnected(state.connected) }).catch(fail)
      }, [])
      useEffect(() => {
        if (!connected) return
        const stop = new AbortController()
        // Not for every letter.
        const wait = setTimeout(() => {
          ask(`online/search?q=${encodeURIComponent(query)}`, { signal: stop.signal })
            .then(value => { setFound(value); setProblem(undefined) }).catch(fail)
        }, query ? 250 : 0)
        return () => { clearTimeout(wait); stop.abort() }
      }, [connected, query])

      async function run(name, work) {
        setBusy(name)
        setProblem(undefined)
        try { await work() } catch (error) { fail(error) }
        setBusy(undefined)
      }
      const use = pet => { memory.set({ pet, hidden: false }) }
      const button = (label, onClick, props) => h(Button, { size: 'sm', variant: 'outline', disabled: busy !== undefined, onClick, ...props }, label)
      const card = (key, face, name, detail, ...actions) => h('li', { key, 'data-chosen': key === chosen },
        face, h('strong', { title: name }, name), h('small', { title: detail }, detail), h('div', null, ...actions))
      const choose = (key, name) => key === chosen
        ? button('In use', undefined, { key: 'use', disabled: true })
        : button('Use', () => { use(key) }, { key: 'use', 'aria-label': `Use ${name}` })
      const here = new Map(pets.filter(({ source }) => source !== 'bundled').map(({ id, source }) => [id, `${source}/${id}`]))

      return h('div', { className: 'bundsh-pets' },
        h('h2', null, 'Pet'),
        h('p', null, 'It shows what your sessions are doing. Click it to open the session that it is about.'),
        h('div', null, button(hidden ? 'Show the pet' : 'Hide the pet', () => { memory.set({ hidden: !hidden }) })),
        problem && h('p', { role: 'alert' }, problem),
        h('h3', null, 'On this computer'),
        h('ul', null, pets.map(({ id, source, name, by }) => {
          const key = `${source}/${id}`
          return card(key, h(Face, { pet: key }), name, by ? `by ${by}` : SOURCES[source], choose(key, name),
            source === 'downloaded' && button(busy === key ? 'Removing…' : 'Remove', () => run(key, async () => {
              await post(`remove/${id}`)
              if (memory.get().pet === key) memory.set({ pet: DEFAULT })
              await refresh()
            }), { key: 'remove', 'aria-label': `Remove ${name}` }))
        })),
        h('h3', null, 'More from Petdex'),
        connected === false && [
          h('p', { key: 'what' }, 'Petdex (petdex.dev) is a gallery with thousands of pets that people made. It is not part of bundsh, and nothing is loaded from it until you connect.'),
          h('p', { key: 'costs' }, 'While connected, this page loads its list and previews, so Petdex sees your IP address and which pets you look at. What you type in the search stays on this computer.'),
          h('div', { key: 'connect' }, button(busy === 'connect' ? 'Connecting…' : 'Connect to Petdex', () => run('connect', async () => { setConnected((await post('connect')).connected) }), { variant: 'primary' })),
        ],
        connected && [
          h('p', { key: 'rights' }, 'Petdex does not check who owns a character, and rarely names a license. Many show characters of companies. Check before you use one in public.'),
          h('div', { key: 'search' },
            h(Input, { type: 'search', placeholder: 'Search Petdex', 'aria-label': 'Search Petdex', value: query, onChange: (event) => { setQuery(event.target.value) } }),
            button('Disconnect', () => run('disconnect', async () => {
              setConnected((await post('disconnect')).connected)
              setFound(undefined)
            }))),
          h('small', { key: 'count', role: 'status' }, found ? `${found.total.toLocaleString()} pets` : problem ? '' : 'Loading…'),
          found && h('ul', { key: 'found' }, found.pets.map(({ id, name, kind, by }) => {
            const face = h('img', { src: `/bundsh-pet/online/preview/${id}`, alt: '', loading: 'lazy' })
            const mine = here.get(id)
            return card(mine ?? `online/${id}`, face, name, by ? `by ${by}` : kind, mine ? choose(mine, name)
              : button(busy === id ? 'Getting…' : 'Get', () => run(id, async () => {
                await post(`install/${id}`)
                await refresh()
                use(`downloaded/${id}`)
              }), { key: 'get', 'aria-label': `Get ${name}` }))
          })),
          found && found.pets.length < found.total && h('div', { key: 'more' }, button(busy === 'more' ? 'Loading…' : 'Show more', () => run('more', async () => {
            const { pets: next, total } = await ask(`online/search?q=${encodeURIComponent(query)}&from=${found.pets.length}`)
            // The search can have changed in the meantime.
            setFound(now => now === found ? { ...found, total, pets: [...found.pets, ...next] } : now)
          }))),
        ])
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
        return h('button', { ref: button, type: 'button', className: 'bundsh-pet', hidden: true })
      }))

      ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'bundsh-pet', order: 46, label: () => 'Pet' },
        () => h(Settings, { memory })))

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
              ...ctx.get('settingsNavigation') ? [{ id: 'more', label: 'Get more pets', detail: 'Opens Settings > Pet' }] : [],
            ]
          },
          onSelect({ id }) {
            if (id === 'more') ctx.get('settingsNavigation')?.open({ section: 'bundsh-pet' })
            else if (id === 'show' || id === 'hide') memory.set({ hidden: id === 'hide' })
            else memory.set({ pet: id, hidden: false })
          },
        },
      })
    }

    return { inject: ['slots', 'commandUi', 'sessions', 'uiSession', 'uiSession:sessionStatus', 'uiWorkspace'], apply }
  },
})
