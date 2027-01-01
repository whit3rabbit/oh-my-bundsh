// Loaded by the Web UI as it is, so this is plain JavaScript. The engine lists only bundles that the user installed or
// that DeepSeek ships, and ours is neither. This adds a group to that page with an entry for each of our plugins. The
// engine draws it and does the switching, so a switch here writes what `bundsh plugin enable` and `disable` write.
window.__ModuleLoader__.load({
  id: '@bundsh/gallery',
  factory() {
    const SECTION = 'bundsh'
    const SCOPE = '@bundsh/'
    const PRODUCT = 'Oh My BunDSH'

    function apply(ctx) {
      const listeners = new Set()
      /** Ids of the plugins that are being switched. */
      const busy = new Set()
      let plugins = []
      let problem
      let reads = 0
      let closed = false
      let view = build()

      function build() {
        const text = value => value === undefined ? undefined : ctx.locale.resolveText(value)
        const entries = plugins.map(({ entryId, moduleName, enabled, meta, diagnostic, readOnlyReason }) => {
          const id = moduleName.slice(SCOPE.length)
          const title = text(meta?.title) ?? id
          return { id, entryId, title, enabled, diagnostic, locked: readOnlyReason !== undefined, description: text(meta?.description), icon: meta?.icon }
        }).sort((a, b) => a.title.localeCompare(b.title))
        return {
          entries,
          section: {
            label: PRODUCT,
            entries: entries.map(plugin => ({
              id: plugin.id, label: plugin.title, enabled: plugin.enabled, iconSrc: plugin.icon,
              toggle: {
                checked: plugin.enabled, disabled: plugin.locked || busy.has(plugin.id), label: `Turn ${plugin.title} on or off`,
                onChange: enabled => { void set(plugin, enabled) },
              },
            })),
          },
        }
      }

      function publish() {
        view = build()
        for (const listener of [...listeners]) listener()
      }

      async function load() {
        const read = ++reads
        let answer
        try {
          answer = await ctx.remote.pluginManager.listPlugins()
        } catch {
          return
        }
        // Only the last read counts, because an earlier one may answer later.
        if (closed || read !== reads) return
        if (answer.ok) plugins = answer.value.filter(({ moduleName }) => moduleName.startsWith(SCOPE))
        publish()
      }

      async function set(plugin, enabled) {
        if (busy.has(plugin.id)) return
        busy.add(plugin.id)
        problem = undefined
        publish()
        let message
        try {
          const answer = await ctx.remote.pluginManager.setPluginEnabled(plugin.entryId, enabled)
          await load()
          message = refusal(answer, plugin.title, enabled)
        } catch {
          message = refusal({ ok: false }, plugin.title, enabled)
        } finally {
          busy.delete(plugin.id)
        }
        // Turning this plugin off ends it here.
        if (closed) return
        if (message) problem = { id: plugin.id, message }
        publish()
        // The switch in the list has no room for a message.
        if (message) ctx.get('pluginNavigation')?.openSection(SECTION, plugin.id)
      }

      /** The tab's title has no slot, so replace the engine's name each time the engine writes it. Session titles stay. */
      function nameTab() {
        const engineText = ctx.locale.bind('common')
        let observedTitle
        const rename = () => {
          // Our name may end like the engine's, and each change calls this again.
          if (document.title.endsWith(PRODUCT)) return
          const theirs = engineText('brand.localBuild')
          if (document.title.endsWith(theirs)) document.title = document.title.slice(0, -theirs.length) + PRODUCT
        }
        const attach = () => {
          const title = document.head.querySelector('title')
          if (title === observedTitle) return
          observer.disconnect()
          observedTitle = title
          if (title) observer.observe(title, { childList: true, subtree: true, characterData: true })
          else observer.observe(document.head, { childList: true })
        }
        const observer = new MutationObserver(() => {
          if (!observedTitle) attach()
          rename()
        })
        attach()
        rename()
        return () => { observer.disconnect() }
      }

      const observe = read => ({
        getSnapshot: () => read(view),
        subscribe(listener) {
          if (listeners.size === 0) void load()
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      })
      const refresh = () => {
        problem = undefined
        if (listeners.size > 0) void load()
      }

      // Without these the engine calls itself "DSH Local Build", because its own name is only for DeepSeek's builds.
      ctx.slots.inject('sidebar.brand.name', () => ctx.slots.register({ name: 'sidebar.brand.name' }, () => PRODUCT))
      ctx.effect(nameTab, 'bundsh-gallery: tab title')

      ctx.effect(() => () => { closed = true }, 'bundsh-gallery: reads')
      // Somebody else can switch a plugin: another page, or `bundsh plugin` in a terminal.
      ctx.effect(() => ctx.remote.$on('plugin-manager/changed', refresh), 'bundsh-gallery: changes')
      ctx.on('connection/reset', refresh)
      // Older engines lack this service. There the group is missing, and nothing else changes.
      ctx.inject(['pluginSections'], scope => {
        scope.effect(() => scope.pluginSections.register({ id: SECTION, source: observe(({ section }) => section) }), 'bundsh-gallery: list')
      })
      ctx.slots.inject('plugins.section.detail', () => ctx.slots.register({
        name: 'plugins.section.detail', key: SECTION,
        inject: () => ({ hooks: { gallery: observe(current => current) } }),
      }, ({ entryId, useGallery, renderFactorySlot }) => {
        const plugin = useGallery(current => current).entries.find(({ id }) => id === entryId)
        if (!plugin) return null
        const { id, title, enabled, diagnostic } = plugin
        const message = problem?.id === id ? problem.message : enabled && diagnostic ? `${title} did not start: ${diagnostic}` : undefined
        return renderFactorySlot('plugins.detail.shell', {
          title, iconSrc: plugin.icon, description: plugin.description, statusTag: enabled ? 'On' : 'Off',
          notice: message === undefined ? undefined : { message },
          primaryAction: plugin.locked ? undefined : {
            label: busy.has(id) ? 'Switching…' : enabled ? 'Turn off' : 'Turn on', ariaLabel: `Turn ${title} ${enabled ? 'off' : 'on'}`,
            onClick: () => { void set(plugin, !enabled) },
          },
          preview: { src: `/bundsh-gallery/${id}.svg`, alt: `What ${title} does` },
          facts: { title: 'Details', items: [
            { label: 'Package', value: `${SCOPE}${id}`, mono: true, packageName: true },
            { label: 'In a terminal', value: `bundsh plugin ${enabled ? 'disable' : 'enable'} ${id}`, mono: true },
          ] },
        })
      }))
    }

    /** What to tell the user when the switch did not do what they asked. */
    function refusal(answer, title, enabled) {
      const wanted = enabled ? 'on' : 'off'
      if (!answer.ok) return `${title} could not be turned ${wanted}.`
      const { application, error } = answer.value
      if (application === 'failed') return `${title} could not be turned ${wanted}.${error?.diagnostic ? ` ${error.diagnostic}` : ''}`
      if (application === 'overridden') return `Your own settings decide this for ${title}. Look for its entry in cordis.patch.yml.`
      if (application === 'restart-required') return `Saved. Restart bundsh to turn ${title} ${wanted}.`
      return undefined
    }

    return { inject: ['slots', 'locale', 'remote', 'remote:pluginManager'], apply }
  },
})
