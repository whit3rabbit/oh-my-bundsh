// Loaded by the Web UI as it is, so this is plain JavaScript. The engine lists only bundles that the user installed or
// that DeepSeek ships, and ours is neither. This adds a group to that page with an entry for each of our plugins. The
// engine draws it and does the switching, so a switch here writes what `bundsh plugin enable` and `disable` write.
window.__ModuleLoader__.load({
  id: '@bundsh/gallery',
  factory() {
    const SECTION = 'bundsh'
    const SCOPE = '@bundsh/'
    const PRODUCT = 'Oh My BunDSH'

    /** UI copy: zh first, then en, ja, es, fr, de, ru and pt with the same keys. Titles and descriptions of the plugins themselves are the engine's. */
    const NS = 'bundsh-gallery'
    const zh = {
      toggleSwitchLabel: '打开或关闭 {name}',
      didNotStart: '{name} 没有启动：{diagnostic}',
      statusOn: '开',
      statusOff: '关',
      switching: '切换中…',
      turnOn: '打开',
      turnOff: '关闭',
      turnAria: '{state} {name}',
      stateOn: '打开',
      stateOff: '关闭',
      previewAlt: '{name} 能做什么',
      details: '详情',
      packageLabel: '包名',
      inTerminal: '在终端里',
      refused: '{name} 无法{state}。',
      refusedDiagnostic: '{name} 无法{state}。{diagnostic}',
      overridden: '{name} 由你自己的设置决定。请在 cordis.patch.yml 中查找它的条目。',
      restartRequired: '已保存。重启 bundsh 以{state} {name}。',
    }
    const en = {
      toggleSwitchLabel: 'Turn {name} on or off',
      didNotStart: '{name} did not start: {diagnostic}',
      statusOn: 'On',
      statusOff: 'Off',
      switching: 'Switching…',
      turnOn: 'Turn on',
      turnOff: 'Turn off',
      turnAria: 'Turn {name} {state}',
      stateOn: 'on',
      stateOff: 'off',
      previewAlt: 'What {name} does',
      details: 'Details',
      packageLabel: 'Package',
      inTerminal: 'In a terminal',
      refused: '{name} could not be turned {state}.',
      refusedDiagnostic: '{name} could not be turned {state}.{diagnostic}',
      overridden: 'Your own settings decide this for {name}. Look for its entry in cordis.patch.yml.',
      restartRequired: 'Saved. Restart bundsh to turn {name} {state}.',
    }
    const ja = {
      toggleSwitchLabel: '{name} をオンまたはオフにする',
      didNotStart: '{name} が起動しませんでした：{diagnostic}',
      statusOn: 'オン',
      statusOff: 'オフ',
      switching: '切り替え中…',
      turnOn: 'オンにする',
      turnOff: 'オフにする',
      turnAria: '{name} を{state}にする',
      stateOn: 'オン',
      stateOff: 'オフ',
      previewAlt: '{name} ができること',
      details: '詳細',
      packageLabel: 'パッケージ',
      inTerminal: 'ターミナルで',
      refused: '{name} を{state}にできませんでした。',
      refusedDiagnostic: '{name} を{state}にできませんでした。{diagnostic}',
      overridden: '{name} はあなた自身の設定で決まります。cordis.patch.yml の該当する項目を確認してください。',
      restartRequired: '保存しました。bundsh を再起動すると {name} を{state}にできます。',
    }
    const es = {
      toggleSwitchLabel: 'Activar o desactivar {name}',
      didNotStart: '{name} no se inició: {diagnostic}',
      statusOn: 'Activo',
      statusOff: 'Inactivo',
      switching: 'Cambiando…',
      turnOn: 'Activar',
      turnOff: 'Desactivar',
      turnAria: '{state} {name}',
      stateOn: 'activar',
      stateOff: 'desactivar',
      previewAlt: 'Qué hace {name}',
      details: 'Detalles',
      packageLabel: 'Paquete',
      inTerminal: 'En un terminal',
      refused: 'No se pudo {state} {name}.',
      refusedDiagnostic: 'No se pudo {state} {name}.{diagnostic}',
      overridden: 'Tus propios ajustes deciden esto para {name}. Busca su entrada en cordis.patch.yml.',
      restartRequired: 'Guardado. Reinicia bundsh para {state} {name}.',
    }
    const fr = {
      toggleSwitchLabel: 'Activer ou désactiver {name}',
      didNotStart: '{name} n’a pas démarré : {diagnostic}',
      statusOn: 'Actif',
      statusOff: 'Inactif',
      switching: 'Changement…',
      turnOn: 'Activer',
      turnOff: 'Désactiver',
      turnAria: '{name} : {state}',
      stateOn: 'activation',
      stateOff: 'désactivation',
      previewAlt: 'Ce que fait {name}',
      details: 'Détails',
      packageLabel: 'Paquet',
      inTerminal: 'Dans un terminal',
      refused: '{name} : {state} impossible.',
      refusedDiagnostic: '{name} : {state} impossible.{diagnostic}',
      overridden: 'Ce sont vos propres paramètres qui décident de cela pour {name}. Cherchez son entrée dans cordis.patch.yml.',
      restartRequired: 'Enregistré. Redémarrez bundsh pour terminer ({name} : {state}).',
    }
    const de = {
      toggleSwitchLabel: '{name} aktivieren oder deaktivieren',
      didNotStart: '{name} ist nicht gestartet: {diagnostic}',
      statusOn: 'Aktiv',
      statusOff: 'Inaktiv',
      switching: 'Wird umgeschaltet…',
      turnOn: 'Aktivieren',
      turnOff: 'Deaktivieren',
      turnAria: '{name} {state}',
      stateOn: 'aktivieren',
      stateOff: 'deaktivieren',
      previewAlt: 'Was {name} macht',
      details: 'Details',
      packageLabel: 'Paket',
      inTerminal: 'Im Terminal',
      refused: '{name} ließ sich nicht {state}.',
      refusedDiagnostic: '{name} ließ sich nicht {state}.{diagnostic}',
      overridden: 'Deine eigenen Einstellungen entscheiden das für {name}. Suche nach seinem Eintrag in cordis.patch.yml.',
      restartRequired: 'Gespeichert. Starte bundsh neu, um {name} zu {state}.',
    }
    const ru = {
      toggleSwitchLabel: 'Включить или выключить {name}',
      didNotStart: '{name} не запустился: {diagnostic}',
      statusOn: 'Включён',
      statusOff: 'Выключен',
      switching: 'Переключение…',
      turnOn: 'Включить',
      turnOff: 'Выключить',
      turnAria: '{state} {name}',
      stateOn: 'включить',
      stateOff: 'выключить',
      previewAlt: 'Что делает {name}',
      details: 'Подробности',
      packageLabel: 'Пакет',
      inTerminal: 'В терминале',
      refused: 'Не удалось {state} {name}.',
      refusedDiagnostic: 'Не удалось {state} {name}.{diagnostic}',
      overridden: 'Для {name} это решают ваши собственные настройки. Найдите его запись в cordis.patch.yml.',
      restartRequired: 'Сохранено. Перезапустите bundsh, чтобы {state} {name}.',
    }
    const pt = {
      toggleSwitchLabel: 'Ativar ou desativar {name}',
      didNotStart: '{name} não foi iniciado: {diagnostic}',
      statusOn: 'Ativado',
      statusOff: 'Desativado',
      switching: 'Alterando…',
      turnOn: 'Ativar',
      turnOff: 'Desativar',
      turnAria: '{state} {name}',
      stateOn: 'ativar',
      stateOff: 'desativar',
      previewAlt: 'O que {name} faz',
      details: 'Detalhes',
      packageLabel: 'Pacote',
      inTerminal: 'Em um terminal',
      refused: 'Não foi possível {state} {name}.',
      refusedDiagnostic: 'Não foi possível {state} {name}.{diagnostic}',
      overridden: 'Suas próprias configurações decidem isso para {name}. Procure a entrada dele em cordis.patch.yml.',
      restartRequired: 'Salvo. Reinicie o bundsh para {state} {name}.',
    }

    /** The languages we ship, English last, so a lookup can fall back to it. */
    const DICTS = { zh, ja, es, fr, de, ru, pt, en }

    /** `{name}` placeholders, in one pass, so that a value which looks like one stays as it is. */
    function fill(text, params = {}) {
      return text.replace(/\{(\w+)\}/gu, (whole, name) => Object.hasOwn(params, name) ? String(params[name]) : whole)
    }

    /** English by default, or the browser's language when we ship it. Without the host's locale service. */
    function browserT(key, params) {
      const language = typeof navigator === 'undefined' ? undefined : navigator.language
      const base = (language ?? 'en').toLowerCase().split('-')[0] ?? 'en'
      return fill((DICTS[base] ?? en)[key] ?? key, params)
    }

    /** With the host's locale service, `t` follows the Language setting live, and the service fills the placeholders. */
    function makeT(ctx) {
      const service = ctx.locale
      if (service === undefined || typeof service.register !== 'function') return browserT
      ctx.effect(() => service.register(NS, DICTS), 'bundsh-gallery: locale')
      return service.bind(NS)
    }

    function apply(ctx) {
      const t = makeT(ctx)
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
                checked: plugin.enabled, disabled: plugin.locked || busy.has(plugin.id), label: t('toggleSwitchLabel', { name: plugin.title }),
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
          message = refusal(answer, plugin.title, enabled, t)
        } catch {
          message = refusal({ ok: false }, plugin.title, enabled, t)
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
        const message = problem?.id === id ? problem.message : enabled && diagnostic ? t('didNotStart', { name: title, diagnostic }) : undefined
        return renderFactorySlot('plugins.detail.shell', {
          title, iconSrc: plugin.icon, description: plugin.description, statusTag: enabled ? t('statusOn') : t('statusOff'),
          notice: message === undefined ? undefined : { message },
          primaryAction: plugin.locked ? undefined : {
            label: busy.has(id) ? t('switching') : enabled ? t('turnOff') : t('turnOn'),
            ariaLabel: t('turnAria', { name: title, state: enabled ? t('stateOff') : t('stateOn') }),
            onClick: () => { void set(plugin, !enabled) },
          },
          preview: { src: `/bundsh-gallery/${id}.svg`, alt: t('previewAlt', { name: title }) },
          facts: { title: t('details'), items: [
            { label: t('packageLabel'), value: `${SCOPE}${id}`, mono: true, packageName: true },
            { label: t('inTerminal'), value: `bundsh plugin ${enabled ? 'disable' : 'enable'} ${id}`, mono: true },
          ] },
        })
      }))
    }

    /** What to tell the user when the switch did not do what they asked. */
    function refusal(answer, title, enabled, t) {
      const state = enabled ? 'stateOn' : 'stateOff'
      if (!answer.ok) return t('refused', { name: title, state: t(state) })
      const { application, error } = answer.value
      if (application === 'failed') return t('refusedDiagnostic', { name: title, state: t(state), diagnostic: error?.diagnostic ? ` ${error.diagnostic}` : '' })
      if (application === 'overridden') return t('overridden', { name: title })
      if (application === 'restart-required') return t('restartRequired', { name: title, state: t(state) })
      return undefined
    }

    return { inject: ['slots', 'locale', 'remote', 'remote:pluginManager'], apply }
  },
})
