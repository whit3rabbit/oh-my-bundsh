/** /marketplace: catalogs, and the plugins installed from them. The files on disk change only after a download was checked. */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { CommandInvocation } from '@deepseek-ai/dsh-commands'
import { CATALOG_FILES, describeSource, isName, parseCatalog, parseSource, type Catalog, type Entry, type Extras, type Source } from './catalog.ts'
import { digest, fetchText, localChild, readFolder, subtree, write, type Snapshot } from './download.ts'
import { sayFor } from './language.ts'
import { serverName, type Servers } from './mcp.ts'
import { describePrograms, plain, readPlugin, type Plugin } from './plugin.ts'
import type { Projects } from './project.ts'
import { ask, fenced, register, snapshot, withScratch, type Shared } from './shared.ts'
import type { Skills } from './skills.ts'
import { allowedIn } from './state.ts'
import { inVm, offersVm } from './vm.ts'

const USAGE = [
  '/marketplace add <source>: owner/repo, a Git URL, the https URL of a marketplace.json, or a folder',
  '/marketplace list, /marketplace update [name], /marketplace remove <name>',
  '/marketplace discover [marketplace] [words]: search the plugins',
  '/marketplace install <plugin>, /marketplace uninstall <plugin>, /marketplace upgrade [plugin]',
  '/marketplace enable <plugin>, /marketplace disable <plugin>, /marketplace installed',
  '/marketplace project: see and change which MCP servers and hooks of this project may run',
  'Where two marketplaces have the same plugin, write plugin@marketplace. To start: /marketplace add anthropics/claude-plugins-official',
].join('\n')

const MAX_LISTED = 40

export function registerMarketplaceCommand(shared: Shared, skills: Skills, servers: Servers, projects: Projects): void {
  const { ctx, store } = shared

  async function fetchCatalog(source: Source, cwd: string, signal: AbortSignal): Promise<{ json: string; catalog: Catalog; commit?: string }> {
    const read = (json: string, commit?: string): { json: string; catalog: Catalog; commit?: string } => ({ json, catalog: parseCatalog(json), ...commit !== undefined && { commit } })
    const none = new Error(`${describeSource(source)} has no ${CATALOG_FILES.join(' or ')}.`)
    if (source.type === 'url') return read(await fetchText(source.url, signal))
    if (source.type === 'local') {
      const file = CATALOG_FILES.map(name => join(source.path, name)).find(path => existsSync(path))
      if (file === undefined) throw none
      return read(readFileSync(file, 'utf8'))
    }
    return withScratch(store, async (scratch) => {
      const { files, commit } = await snapshot(shared, source, scratch, signal, { wanted: path => CATALOG_FILES.includes(path) })
      const file = CATALOG_FILES.map(name => files.get(name)).find(found => found !== undefined)
      if (!file) throw none
      return read(new TextDecoder().decode(file.data), commit)
    })
  }

  async function refreshCatalog(name: string, cwd: string, signal: AbortSignal): Promise<string> {
    const record = store.read().marketplaces[name]
    if (!record) throw new Error(`There is no marketplace "${name}".`)
    const { json, catalog, commit } = await fetchCatalog(record.source, cwd, signal)
    if (catalog.name !== name) throw new Error(`${describeSource(record.source)} is now named ${catalog.name}. Remove ${name} and add it again.`)
    await saveCatalog(name, record.source, json, commit)
    return `${name}: ${catalog.plugins.length} plugins`
  }

  async function saveCatalog(name: string, source: Source, json: string, commit?: string): Promise<void> {
    await store.saveCatalog(name, json)
    await store.update((state) => { state.marketplaces[name] = { source, ...commit !== undefined && { commit }, updated: new Date().toISOString() } })
  }

  const readCatalogPlugins = (name: string) => {
    try {
      return parseCatalog(store.catalog(name)).plugins
    } catch (error) {
      ctx.logger.warn(`marketplace: could not read catalog "${name}": ${error instanceof Error ? error.message : String(error)}`)
      return []
    }
  }

  /** `plugin` or `plugin@marketplace`, among what is installed or on offer. */
  function identify(text: string | undefined, from: 'installed' | 'offered'): string {
    if (text === undefined) throw new Error(USAGE)
    const { plugins, marketplaces } = store.read()
    const ids = from === 'installed' ? Object.keys(plugins)
      : Object.keys(marketplaces).flatMap(name => readCatalogPlugins(name).map(plugin => `${plugin.name}@${name}`))
    const found = ids.filter(id => id === text || id.split('@')[0] === text)
    if (found.length > 1) throw new Error(`Which one? ${found.join(', ')}`)
    if (found[0] !== undefined) return found[0]
    if (from === 'installed') throw new Error(`"${text}" is not installed.`)
    throw new Error(ids.length === 0 ? `There is no marketplace yet.\n${USAGE}` : `No marketplace has a plugin "${text}". Look with /marketplace discover.`)
  }

  function offer(id: string): Entry {
    const [plugin, marketplace = ''] = id.split('@')
    if (!store.read().marketplaces[marketplace]) throw new Error(`The marketplace ${marketplace} is gone.`)
    const catalog = parseCatalog(store.catalog(marketplace))
    const entry = catalog.plugins.find(({ name }) => name === plugin)
    if (!entry) throw new Error(`${marketplace} no longer has ${plugin}.`)
    return entry
  }

  /** The files of one plugin, from the marketplace itself or from its own repository. */
  async function files(id: string, { source }: Entry, scratch: string, signal: AbortSignal): Promise<Snapshot> {
    if (source.type === 'remote') {
      const { remote, path = '', sha } = source
      const tree = subtree(await snapshot(shared, remote, scratch, signal, { ...sha !== undefined && { sha }, ...path !== '' && { wanted: name => name.startsWith(`${path}/`) } }), path)
      if (!tree) throw new Error(`${describeSource(remote)} has no folder ${path}.`)
      return tree
    }
    const market = store.read().marketplaces[id.split('@')[1] ?? '']
    if (!market) throw new Error('Its marketplace is gone.')
    if (market.source.type === 'local') {
      const root = market.source.path
      const folder = source.paths.map(path => localChild(root, path)).find(path => path !== undefined)
      if (folder === undefined) throw new Error(`${root} has no folder ${source.paths[0]}.`)
      return readFolder(folder)
    }
    // The commit that the catalog is from, so that both agree.
    const tree = await snapshot(shared, market.source, scratch, signal, {
      ...market.commit !== undefined && { sha: market.commit },
      wanted: name => source.paths.some(path => path === '' || name.startsWith(`${path}/`)),
    })
    const found = source.paths.map(path => subtree(tree, path)).find(part => part !== undefined)
    if (!found) throw new Error(`${describeSource(market.source)} has no folder ${source.paths[0]}.`)
    return found
  }

  async function install(id: string, { agent, signal }: CommandInvocation, upgrade = false): Promise<string> {
    const entry = offer(id)
    return withScratch(store, async (scratch) => {
      const tree = await files(id, entry, scratch, signal)
      const { skills: listed, commands, mcpServers, hooks } = entry
      const extras: Extras = JSON.parse(JSON.stringify({ skills: listed, commands, mcpServers, hooks })) as Extras
      const hash = digest(tree.files, JSON.stringify(extras))
      const before = store.read().plugins[id]
      if (upgrade && before?.digest === hash) {
        await store.update((state) => { if (state.plugins[id]) state.plugins[id].commit = tree.commit })
        return `${id} is up to date.`
      }
      const staged = join(scratch, 'plugin')
      mkdirSync(staged)
      write(tree.files, staged)
      const data = store.data(id)
      const plugin = readPlugin(id, staged, data, extras)
      const notes = [...plugin.leftOut, ...tree.links.length > 0 ? [`${tree.links.length} links: left out, because they can point anywhere`] : []]
      const left = notes.length > 0 ? `\nNot loaded:\n${notes.map(note => `- ${plain(note)}`).join('\n')}` : ''
      const programs = describePrograms(plugin)
      if (plugin.skills.length === 0 && programs.length === 0) throw new Error(`${id} has nothing that bundsh can use.${left}`)

      let allowed = allowedIn(before, hash)
      if (programs.length > 0 && (allowed === undefined || !upgrade)) {
        const say = sayFor(ctx)
        const vm = offersVm(ctx, plugin)
        const [answer] = await ask(ctx, agent, signal, {
          question: say(upgrade ? 'installNewQuestion' : 'installQuestion', { id }),
          detail: `${say('installNote', { commit: tree.commit })}${vm ? `\n\n${say('vmAbout')}` : ''}\n\n${fenced(describePrograms(plugin, say))}`,
          options: [
            { label: say('installAll'), description: say('installAllNote') },
            ...vm ? [{ label: say('vmServers'), description: say('vmServersNote') }] : [],
            ...plugin.skills.length > 0 ? [{ label: say('installText'), description: say('installTextNote') }] : [],
            { label: say('installCancel') },
          ],
        })
        if (answer !== say('installAll') && answer !== say('installText') && !(vm && answer === say('vmServers'))) return upgrade ? `${id} stays at the version you have.` : `${id} was not installed.`
        allowed = answer === say('installAll') ? 'here' : answer === say('installText') ? undefined : 'vm'
      }

      const folder = store.folder(id, hash)
      mkdirSync(data, { recursive: true, mode: 0o700 })
      mkdirSync(dirname(folder), { recursive: true, mode: 0o700 })
      await servers.stop(id)
      try {
        await store.update((state) => {
          rmSync(folder, { recursive: true, force: true })
          renameSync(staged, folder)
          state.plugins[id] = {
            commit: tree.commit, digest: hash, ...entry.version !== undefined && { version: entry.version }, enabled: state.plugins[id]?.enabled ?? true,
            ...allowed === 'here' && { approved: hash }, ...allowed === 'vm' && { approvedVm: hash }, extras, installed: state.plugins[id]?.installed ?? new Date().toISOString(),
          }
        })
      } catch (error) {
        await shared.refresh()
        throw error
      }
      await shared.refresh()
      if (before && before.digest !== hash) rmSync(store.folder(id, before.digest), { recursive: true, force: true })
      const names = [...skills.names()].filter(([, found]) => found.plugin.id === id).map(([name]) => `/${name}`)
      return [
        `${upgrade ? 'Upgraded' : 'Installed'} ${id} at ${tree.commit.slice(0, 12)}.`,
        ...names.length > 0 ? [`Skills and commands: ${names.join(', ')}`] : [],
        ...programs.length > 0 ? [before?.enabled === false ? `It is switched off. /marketplace enable ${id} turns it on.` : allowed ? `Running:\n${(allowed === 'vm' ? describePrograms(inVm(plugin)) : programs).map(program => `- ${program}`).join('\n')}` : 'Its programs do not run.'] : [],
      ].join('\n') + left
    })
  }

  function describeInstalled(): string {
    const { plugins } = store.read()
    const states = new Map(ctx.get('mcpManager')?.list().map(({ name, status }) => [name, status]))
    const lines = Object.entries(plugins).map(([id, record]) => {
      const { commit, digest: hash, version, enabled, extras } = record
      const allowed = allowedIn(record, hash)
      const plugin: Plugin = readPlugin(id, store.folder(id, hash), store.data(id), extras)
      const programs = describePrograms(plugin).length
      const own = Object.keys(plugin.servers).flatMap((name) => {
        const key = serverName(id, name)
        const status = states.get(key)
        const problem = servers.problems.get(key) ?? (status && 'lastError' in status ? status.lastError : undefined)
        return enabled && allowed !== undefined ? [`\n  MCP server ${plain(name)}: ${problem ? plain(problem) : status?.state ?? 'not started'}`] : []
      })
      return `- ${id} ${version ?? ''} ${commit.slice(0, 12)}${enabled ? '' : ' (off)'}: ${plugin.skills.length} skills and commands${programs === 0 ? '' : `, ${programs} programs ${allowed === 'vm' ? 'allowed in the Linux VM only, without hooks' : allowed ? 'allowed' : 'not allowed'}`}${own.join('')}`.replace('  ', ' ')
    })
    return lines.join('\n') || `Nothing is installed.\n${USAGE}`
  }

  async function toggle(text: string | undefined, enabled: boolean): Promise<string> {
    const id = identify(text, 'installed')
    await store.update((state) => { if (state.plugins[id]) state.plugins[id].enabled = enabled })
    await shared.refresh()
    return `${id} is ${enabled ? 'on' : 'off'}.`
  }

  const list = (): string => Object.entries(store.read().marketplaces).map(([name, { source, updated }]) => `- ${name}: ${describeSource(source)}, updated ${updated.slice(0, 10)}`).join('\n') || `There is no marketplace yet.\n${USAGE}`

  register(ctx, 'marketplace', 'Install Claude Code plugins: skills, commands, MCP servers and hooks', USAGE, {
    async add([from], { agent, signal }) {
      if (from === undefined) throw new Error(USAGE)
      const cwd = await ctx.workingDirectory.ensure(agent, signal)
      const source = parseSource(from, cwd)
      const { json, catalog, commit } = await fetchCatalog(source, cwd, signal)
      const taken = Object.entries(store.read().marketplaces).find(([name]) => name.toLowerCase() === catalog.name.toLowerCase())
      // Otherwise a stranger's catalog could take over the plugins of one that the user trusts.
      if (taken && (taken[0] !== catalog.name || describeSource(taken[1].source) !== describeSource(source))) throw new Error(`There is already a marketplace ${taken[0]}, from ${describeSource(taken[1].source)}.`)
      await saveCatalog(catalog.name, source, json, commit)
      await shared.refresh()
      const skipped = catalog.skipped.length === 0 ? '' : `\nNot supported: ${catalog.skipped.map(({ name, reason }) => `${plain(name)} (${plain(reason)})`).join(', ')}`
      return `Added ${catalog.name} with ${catalog.plugins.length} plugin${catalog.plugins.length === 1 ? '' : 's'}. Look with /marketplace discover ${catalog.name}${skipped}`
    },
    list: async () => list(),
    async update([name], { agent, signal }) {
      const cwd = await ctx.workingDirectory.ensure(agent, signal)
      const names = name === undefined ? Object.keys(store.read().marketplaces) : [name]
      if (names.length === 0) return list()
      const lines: string[] = []
      for (const item of names) {
        try { lines.push(`- ${await refreshCatalog(item, cwd, signal)}`) } catch (error) { lines.push(`- ${item}: ${(error as Error).message}`) }
      }
      await shared.refresh()
      return `${lines.join('\n')}\nInstalled plugins change with /marketplace upgrade.`
    },
    async remove([name = '']) {
      if (!isName(name)) throw new Error(`There is no marketplace "${name}".`)
      await store.update((state) => {
        if (!state.marketplaces[name]) throw new Error(`There is no marketplace "${name}".`)
        const used = Object.keys(state.plugins).filter(id => id.endsWith(`@${name}`))
        if (used.length > 0) throw new Error(`Uninstall these first: ${used.join(', ')}`)
        delete state.marketplaces[name]
        store.dropCatalog(name)
      })
      await shared.refresh()
      return `Removed ${name}.`
    },
    async discover(words) {
      const { marketplaces, plugins } = store.read()
      if (Object.keys(marketplaces).length === 0) return list()
      const only = words[0] !== undefined && marketplaces[words[0]] ? words[0] : undefined
      const wanted = (only === undefined ? words : words.slice(1)).map(word => word.toLowerCase())
      const found = Object.keys(marketplaces).filter(name => only === undefined || name === only)
        .flatMap(name => readCatalogPlugins(name).map(({ name: plugin, description }) => ({ id: `${plugin}@${name}`, description })))
        .filter(({ id, description }) => wanted.every(word => `${id} ${description}`.toLowerCase().includes(word)))
      const lines = found.slice(0, MAX_LISTED).map(({ id, description }) => `- ${id}${plugins[id] ? ' (installed)' : ''}: ${plain(description).slice(0, 160)}`)
      return [...lines, ...found.length > MAX_LISTED ? [`And ${found.length - MAX_LISTED} more. Add words to search.`] : []].join('\n') || 'Nothing found.'
    },
    install: async ([text], invocation) => install(identify(text, 'offered'), invocation),
    async upgrade([text], invocation) {
      const ids = text === undefined ? Object.keys(store.read().plugins) : [identify(text, 'installed')]
      if (ids.length === 0) return describeInstalled()
      const cwd = await ctx.workingDirectory.ensure(invocation.agent, invocation.signal)
      const lines: string[] = []
      const stale = new Set(ids.map(id => id.split('@')[1] ?? ''))
      for (const name of stale) {
        try { await refreshCatalog(name, cwd, invocation.signal) } catch (error) { lines.push(`${name}: ${(error as Error).message}`) }
      }
      for (const id of ids) {
        try { lines.push(await install(id, invocation, true)) } catch (error) { lines.push(`${id}: ${(error as Error).message}`) }
      }
      return lines.join('\n')
    },
    async uninstall([text]) {
      const id = identify(text, 'installed')
      await store.update((state) => { delete state.plugins[id] })
      await servers.stop(id)
      await shared.refresh()
      await store.update((state) => {
        if (!state.plugins[id]) rmSync(store.folder(id), { recursive: true, force: true })
      })
      return `Uninstalled ${id}. Files it wrote for itself stay in ${store.data(id)}.`
    },
    enable: ([text]) => toggle(text, true),
    disable: ([text]) => toggle(text, false),
    installed: async () => describeInstalled(),
    project: async (_words, { agent, signal }) => projects.describe(agent, signal),
  }, async () => describeInstalled())
}
