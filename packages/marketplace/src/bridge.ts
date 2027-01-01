/** Optional Cordis bridge service exposing marketplace & /skills operations to sibling plugins (e.g. @bundsh/skills-manager). */
import { existsSync, lstatSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isSkillName } from '@deepseek-ai/dsh-skill'
import { CATALOG_FILES, describeSource, isName, parseCatalog, parseSource, type Catalog, type Entry, type Extras, type Source } from './catalog.ts'
import { digest, fetchText, localChild, readFolder, subtree, write, type Snapshot } from './download.ts'
import { serverName, type Servers } from './mcp.ts'
import { checkSkill, describePrograms, plain, readPlugin, type Plugin } from './plugin.ts'
import { snapshot, withScratch, type Shared } from './shared.ts'
import type { Skills } from './skills.ts'
import { allowedIn, type SkillRecord } from './state.ts'
import { inVm, offersVm, vmOf } from './vm.ts'

export interface BridgeCatalogPlugin {
  id: string
  name: string
  marketplace: string
  description: string
  version?: string
  installed: boolean
}

export interface BridgeCatalog {
  name: string
  source: string
  updated: string
  commit?: string
  plugins: BridgeCatalogPlugin[]
}

export interface BridgeMcpServer {
  name: string
  state: string
  error?: string
}

export interface BridgeInstalledPlugin {
  id: string
  name: string
  marketplace: string
  version?: string
  commit: string
  digest: string
  enabled: boolean
  approved: boolean
  /** Its MCP servers may run, but only in the Linux VM, and no hooks. */
  vm: boolean
  skills: { name: string; description: string; modelInvocable: boolean; userInvocable: boolean; path: string }[]
  programs: string[]
  servers: BridgeMcpServer[]
  leftOut: string[]
}

export interface BridgeManagedSkill {
  name: string
  source: string
  path: string
  commit: string
  digest: string
  edited: boolean
}

export interface MarketplaceSnapshot {
  catalogs: BridgeCatalog[]
  plugins: BridgeInstalledPlugin[]
  skills: BridgeManagedSkill[]
  disabledSkills: string[]
}

export interface PluginPreview {
  id: string
  commit: string
  digest: string
  skills: string[]
  programs: string[]
  leftOut: string[]
  needsApproval: boolean
  alreadyApproved: boolean
  /** What was approved already counts only in the Linux VM. */
  inVm: boolean
  /** The user can choose the Linux VM for it. */
  vmOffered: boolean
}

export interface MarketplaceBridge {
  snapshot(): MarketplaceSnapshot
  onChange(listener: () => void): () => void
  setSkillDisabled(name: string, disabled: boolean): Promise<void>
  addCatalog(from: string, cwd: string, signal: AbortSignal): Promise<{ name: string; count: number; skipped: { name: string; reason: string }[] }>
  updateCatalog(name: string | undefined, cwd: string, signal: AbortSignal): Promise<{ results: { name: string; ok: boolean; message: string }[] }>
  removeCatalog(name: string): Promise<void>
  previewPlugin(id: string, signal: AbortSignal, options?: { refreshCatalog?: boolean }): Promise<PluginPreview>
  installPlugin(id: string, options: { mode: 'all' | 'vm' | 'text-only'; expectedDigest?: string; upgrade?: boolean }, signal: AbortSignal): Promise<{
    id: string
    commit: string
    digest: string
    approved: boolean
    skills: string[]
    programs: string[]
    leftOut: string[]
    /** An upgrade found the files that were there. `approved` can have changed all the same. */
    upToDate?: boolean
  }>
  uninstallPlugin(id: string): Promise<void>
  setPluginEnabled(id: string, enabled: boolean): Promise<void>
  addSkills(from: string, names: string[] | 'all' | undefined, cwd: string, signal: AbortSignal): Promise<{
    commit: string
    available: { name: string; description: string }[]
    installed: { name: string; status: string; error?: string }[]
    problems: string[]
    needsSelection: boolean
  }>
  updateSkills(name: string | undefined, signal: AbortSignal): Promise<{
    results: { name: string; status: 'updated' | 'up-to-date' | 'missing' | 'edited' | 'error'; message: string }[]
  }>
  removeSkill(name: string, force?: boolean): Promise<{ removed: boolean; needsConfirm?: boolean; message: string }>
}

function findSkills({ files }: Snapshot): { found: Map<string, { path: string; description: string }>; problems: string[] } {
  const found = new Map<string, { path: string; description: string }>()
  const problems: string[] = []
  for (const [file, { data }] of files) {
    if (!/^(?:(?:(?:\.claude\/|\.agents\/)?skills\/)?[^/]+\/)?SKILL\.md$/u.test(file)) continue
    const result = checkSkill(new TextDecoder().decode(data))
    if ('problem' in result) problems.push(`${file}: ${result.problem}`)
    else if (!found.has(result.name)) found.set(result.name, { path: file === 'SKILL.md' ? '' : dirname(file), description: result.description })
  }
  return { found, problems }
}

export function createMarketplaceBridge(
  shared: Shared,
  skills: Skills,
  servers: Servers,
  onChange: (listener: () => void) => () => void,
): MarketplaceBridge {
  const { ctx, store } = shared

  async function fetchCatalog(source: Source, signal: AbortSignal): Promise<{ json: string; catalog: Catalog; commit?: string }> {
    const read = (json: string, commit?: string): { json: string; catalog: Catalog; commit?: string } => ({ json, catalog: parseCatalog(json), ...commit !== undefined && { commit } })
    const none = new Error(`${describeSource(source)} has no ${CATALOG_FILES.join(' or ')}.`)
    if (source.type === 'url') return read(await fetchText(source.url, signal))
    if (source.type === 'local') {
      const file = CATALOG_FILES.map(name => join(source.path, name)).find(path => existsSync(path))
      if (file === undefined) throw none
      return read(await Bun.file(file).text())
    }
    return withScratch(store, async (scratch) => {
      const { files, commit } = await snapshot(shared, source, scratch, signal, { wanted: path => CATALOG_FILES.includes(path) })
      const file = CATALOG_FILES.map(name => files.get(name)).find(found => found !== undefined)
      if (!file) throw none
      return read(new TextDecoder().decode(file.data), commit)
    })
  }

  async function saveCatalog(name: string, source: Source, json: string, commit?: string): Promise<void> {
    await store.saveCatalog(name, json)
    await store.update((state) => { state.marketplaces[name] = { source, ...commit !== undefined && { commit }, updated: new Date().toISOString() } })
  }

  function offer(id: string): Entry {
    const [plugin, marketplace = ''] = id.split('@')
    if (!marketplace || !store.read().marketplaces[marketplace]) throw new Error(`Marketplace "${marketplace || id}" is not installed.`)
    const catalog = parseCatalog(store.catalog(marketplace))
    const entry = catalog.plugins.find(({ name }) => name === plugin)
    if (!entry) throw new Error(`${marketplace} no longer has plugin "${plugin}".`)
    return entry
  }

  async function pluginFiles(id: string, { source }: Entry, scratch: string, signal: AbortSignal): Promise<Snapshot> {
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
    const tree = await snapshot(shared, market.source, scratch, signal, {
      ...market.commit !== undefined && { sha: market.commit },
      wanted: name => source.paths.some(path => path === '' || name.startsWith(`${path}/`)),
    })
    const found = source.paths.map(path => subtree(tree, path)).find(part => part !== undefined)
    if (!found) throw new Error(`${describeSource(market.source)} has no folder ${source.paths[0]}.`)
    return found
  }

  const isEdited = (name: string, record: SkillRecord): boolean => {
    const folder = join(store.skillsFolder, name)
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
      return lstatSync(folder, { throwIfNoEntry: false }) !== undefined
    }
    try {
      return digest(readFolder(folder).files) !== record.digest
    } catch {
      return true
    }
  }

  async function placeSkill(name: string, record: Omit<SkillRecord, 'digest'>, tree: Snapshot, scratch: string): Promise<void> {
    const files = subtree(tree, record.path)?.files ?? new Map()
    const staged = join(scratch, `skill-${name}`)
    rmSync(staged, { recursive: true, force: true })
    write(files, staged)
    const target = join(store.skillsFolder, name)
    mkdirSync(store.skillsFolder, { recursive: true })
    await store.update((state) => {
      if (lstatSync(target, { throwIfNoEntry: false }) !== undefined && !state.skills[name]) throw new Error(`${target} already exists and was not installed by /skills add.`)
      rmSync(target, { recursive: true, force: true })
      renameSync(staged, target)
      state.skills[name] = { ...record, digest: digest(files) }
    })
  }

  return {
    onChange,

    snapshot(): MarketplaceSnapshot {
      const state = store.read()
      const mcpStates = new Map(ctx.get('mcpManager')?.list().map(({ name, status }) => [name, status]))
      const resolvedNames = skills.names()
      const catalogs: BridgeCatalog[] = Object.entries(state.marketplaces).map(([name, record]) => {
        let entries: BridgeCatalogPlugin[] = []
        try {
          entries = parseCatalog(store.catalog(name)).plugins.map((entry) => {
            const id = `${entry.name}@${name}`
            return {
              id,
              name: entry.name,
              marketplace: name,
              description: entry.description,
              ...entry.version !== undefined && { version: entry.version },
              installed: Boolean(state.plugins[id]),
            }
          })
        } catch { /* damaged catalog file leaves empty list */ }
        return {
          name,
          source: describeSource(record.source),
          updated: record.updated,
          ...record.commit !== undefined && { commit: record.commit },
          plugins: entries,
        }
      })

      const plugins: BridgeInstalledPlugin[] = Object.entries(state.plugins)
        .sort(([, a], [, b]) => a.installed < b.installed ? -1 : 1)
        .map(([id, record]) => {
          const [name = id, marketplace = ''] = id.split('@')
          let plugin: Plugin | undefined
          try {
            plugin = readPlugin(id, store.folder(id, record.digest), store.data(id), record.extras)
          } catch { /* broken plugin folder */ }
          const resolvedSkills = [...resolvedNames.entries()]
            .filter(([, found]) => found.plugin.id === id)
            .map(([skillName, found]) => ({
              name: skillName,
              description: found.part.description,
              modelInvocable: found.part.model,
              userInvocable: found.part.user,
              path: found.part.file,
            }))
          const serverList: BridgeMcpServer[] = plugin ? Object.keys(plugin.servers).map((srvName) => {
            const key = serverName(id, srvName)
            const status = mcpStates.get(key)
            const error = servers.problems.get(key) ?? (status && 'lastError' in status ? status.lastError : undefined)
            return {
              name: srvName,
              state: record.enabled && allowedIn(record, record.digest) ? (status?.state ?? 'not started') : 'stopped',
              ...error ? { error: plain(error) } : {},
            }
          }) : []
          return {
            id,
            name,
            marketplace,
            ...record.version !== undefined && { version: record.version },
            commit: record.commit,
            digest: record.digest,
            enabled: record.enabled,
            approved: allowedIn(record, record.digest) !== undefined,
            vm: allowedIn(record, record.digest) === 'vm',
            skills: resolvedSkills.length > 0 ? resolvedSkills : (plugin?.skills.map(s => ({
              name: s.name, description: s.description, modelInvocable: s.model, userInvocable: s.user, path: s.file,
            })) ?? []),
            programs: plugin ? describePrograms(plugin) : [],
            servers: serverList,
            leftOut: plugin?.leftOut ?? [],
          }
        })

      const managedSkills: BridgeManagedSkill[] = Object.entries(state.skills).map(([name, record]) => ({
        name,
        source: describeSource(record.source),
        path: record.path,
        commit: record.commit,
        digest: record.digest,
        edited: isEdited(name, record),
      }))

      return { catalogs, plugins, skills: managedSkills, disabledSkills: [...state.disabledSkills] }
    },

    async setSkillDisabled(name, disabled) {
      if (typeof name !== 'string' || !isSkillName(name)) {
        throw new Error(`Invalid skill name "${String(name)}".`)
      }
      await store.update((state) => {
        state.disabledSkills = disabled
          ? [...new Set([...state.disabledSkills, name])]
          : state.disabledSkills.filter(item => item !== name)
      })
      await shared.refresh()
    },

    async addCatalog(from, cwd, signal) {
      const source = parseSource(from, cwd)
      const { json, catalog, commit } = await fetchCatalog(source, signal)
      const taken = Object.entries(store.read().marketplaces).find(([name]) => name.toLowerCase() === catalog.name.toLowerCase())
      if (taken && (taken[0] !== catalog.name || describeSource(taken[1].source) !== describeSource(source))) {
        throw new Error(`There is already a marketplace "${taken[0]}" from ${describeSource(taken[1].source)}.`)
      }
      await saveCatalog(catalog.name, source, json, commit)
      await shared.refresh()
      return { name: catalog.name, count: catalog.plugins.length, skipped: catalog.skipped }
    },

    async updateCatalog(name, _cwd, signal) {
      const names = name === undefined ? Object.keys(store.read().marketplaces) : [name]
      const results: { name: string; ok: boolean; message: string }[] = []
      for (const item of names) {
        try {
          const record = store.read().marketplaces[item]
          if (!record) throw new Error(`There is no marketplace "${item}".`)
          const { json, catalog, commit } = await fetchCatalog(record.source, signal)
          if (catalog.name !== item) throw new Error(`${describeSource(record.source)} is now named "${catalog.name}". Remove and re-add it.`)
          await saveCatalog(item, record.source, json, commit)
          results.push({ name: item, ok: true, message: `${catalog.plugins.length} plugins` })
        } catch (error) {
          results.push({ name: item, ok: false, message: error instanceof Error ? error.message : String(error) })
        }
      }
      await shared.refresh()
      return { results }
    },

    async removeCatalog(name) {
      if (!isName(name)) throw new Error(`There is no marketplace "${name}".`)
      await store.update((state) => {
        if (!state.marketplaces[name]) throw new Error(`There is no marketplace "${name}".`)
        const used = Object.keys(state.plugins).filter(id => id.endsWith(`@${name}`))
        if (used.length > 0) throw new Error(`Uninstall these plugins first: ${used.join(', ')}`)
        delete state.marketplaces[name]
        store.dropCatalog(name)
      })
      await shared.refresh()
    },

    async previewPlugin(id, signal, options) {
      if (options?.refreshCatalog) {
        const marketplace = id.split('@')[1]
        if (marketplace && store.read().marketplaces[marketplace]) {
          const record = store.read().marketplaces[marketplace]!
          const { json, catalog, commit } = await fetchCatalog(record.source, signal)
          if (catalog.name !== marketplace) {
            throw new Error(`${describeSource(record.source)} is now named "${catalog.name}". Remove and re-add it.`)
          }
          await saveCatalog(marketplace, record.source, json, commit)
        }
      }
      const entry = offer(id)
      return withScratch(store, async (scratch) => {
        const tree = await pluginFiles(id, entry, scratch, signal)
        const extras: Extras = JSON.parse(JSON.stringify({
          skills: entry.skills, commands: entry.commands, mcpServers: entry.mcpServers, hooks: entry.hooks,
        })) as Extras
        const hash = digest(tree.files, JSON.stringify(extras))
        const staged = join(scratch, 'plugin')
        mkdirSync(staged)
        write(tree.files, staged)
        const plugin = readPlugin(id, staged, store.data(id), extras)
        const programs = describePrograms(plugin)
        const before = store.read().plugins[id]
        const allowed = allowedIn(before, hash)
        const alreadyApproved = allowed !== undefined
        return {
          id,
          commit: tree.commit,
          digest: hash,
          skills: plugin.skills.map(s => s.name),
          programs,
          leftOut: [...plugin.leftOut, ...tree.links.length > 0 ? [`${tree.links.length} links left out`] : []],
          needsApproval: programs.length > 0 && !alreadyApproved,
          alreadyApproved,
          inVm: allowed === 'vm',
          vmOffered: offersVm(ctx, plugin),
        }
      })
    },

    async installPlugin(id, options, signal) {
      const entry = offer(id)
      return withScratch(store, async (scratch) => {
        const tree = await pluginFiles(id, entry, scratch, signal)
        const extras: Extras = JSON.parse(JSON.stringify({
          skills: entry.skills, commands: entry.commands, mcpServers: entry.mcpServers, hooks: entry.hooks,
        })) as Extras
        const hash = digest(tree.files, JSON.stringify(extras))
        const before = store.read().plugins[id]
        const upToDate = options.upgrade === true && before?.digest === hash
        // The same files can still get another answer about their programs. That goes through the checks below, and
        // writes the files again, so that what runs is what the user saw.
        const wanted = options.mode === 'all' ? 'here' : options.mode === 'vm' ? 'vm' : undefined
        if (upToDate && allowedIn(before, hash) === wanted) {
          await store.update((state) => { if (state.plugins[id]) state.plugins[id].commit = tree.commit })
          await shared.refresh()
          return {
            id,
            commit: tree.commit,
            digest: hash,
            approved: wanted !== undefined,
            skills: [],
            programs: [],
            leftOut: [],
            upToDate: true,
          }
        }
        const staged = join(scratch, 'plugin')
        mkdirSync(staged)
        write(tree.files, staged)
        const data = store.data(id)
        const plugin = readPlugin(id, staged, data, extras)
        const leftOut = [...plugin.leftOut, ...tree.links.length > 0 ? [`${tree.links.length} links left out`] : []]
        const programs = describePrograms(plugin)
        if (plugin.skills.length === 0 && programs.length === 0) throw new Error(`${id} has nothing that bundsh can use.`)

        let allowed = allowedIn(before, hash)
        if (programs.length > 0) {
          if (wanted !== undefined && allowed !== wanted && options.expectedDigest !== hash) {
            throw new Error('Plugin contents changed since preview. Please preview and approve again.')
          }
          if (wanted === 'vm' && vmOf(ctx) === undefined) throw new Error('The Linux VM is not there. Turn on the plugin vm and type /vm.')
          allowed = wanted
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
              commit: tree.commit,
              digest: hash,
              ...entry.version !== undefined && { version: entry.version },
              enabled: state.plugins[id]?.enabled ?? true,
              ...allowed === 'here' && { approved: hash },
              ...allowed === 'vm' && { approvedVm: hash },
              extras,
              installed: state.plugins[id]?.installed ?? new Date().toISOString(),
            }
          })
        } catch (error) {
          await shared.refresh()
          throw error
        }
        await shared.refresh()
        if (before && before.digest !== hash) {
          await store.update((state) => {
            if (state.plugins[id]?.digest !== before.digest) {
              rmSync(store.folder(id, before.digest), { recursive: true, force: true })
            }
          })
        }
        const skillNames = [...skills.names()].filter(([, found]) => found.plugin.id === id).map(([name]) => name)
        return { id, commit: tree.commit, digest: hash, approved: allowed !== undefined, skills: skillNames, programs: allowed === 'vm' ? describePrograms(inVm(plugin)) : programs, leftOut, ...upToDate && { upToDate } }
      })
    },

    async uninstallPlugin(id) {
      if (!store.read().plugins[id]) throw new Error(`"${id}" is not installed.`)
      await store.update((state) => { delete state.plugins[id] })
      await servers.stop(id)
      await shared.refresh()
      await store.update((state) => {
        if (!state.plugins[id]) rmSync(store.folder(id), { recursive: true, force: true })
      })
    },

    async setPluginEnabled(id, enabled) {
      if (!store.read().plugins[id]) throw new Error(`"${id}" is not installed.`)
      await store.update((state) => { if (state.plugins[id]) state.plugins[id].enabled = enabled })
      await shared.refresh()
    },

    async addSkills(from, names, cwd, signal) {
      const source = parseSource(from, cwd)
      return withScratch(store, async (scratch) => {
        const tree = await snapshot(shared, source, scratch, signal)
        const { found, problems } = findSkills(tree)
        if (found.size === 0) {
          throw new Error(`${from} has no readable skill. Looking for SKILL.md at the root, in skills/<name>, or in <name>.`)
        }
        const available = [...found.entries()].map(([name, info]) => ({ name, description: info.description }))
        if (names === undefined && available.length > 1) {
          return { commit: tree.commit, available, installed: [], problems, needsSelection: true }
        }
        const chosen = names === 'all' ? available.map(a => a.name) : names ?? available.map(a => a.name)
        if (chosen.length === 0) return { commit: tree.commit, available, installed: [], problems, needsSelection: false }
        const missing = chosen.filter(name => !found.has(name))
        if (missing.length > 0) throw new Error(`${from} has no skill: ${missing.join(', ')}.`)
        const installed: { name: string; status: string; error?: string }[] = []
        for (const name of chosen) {
          const existing = store.read().skills[name]
          try {
            if (existing && describeSource(existing.source) !== describeSource(source)) {
              throw new Error(`already installed from ${describeSource(existing.source)}`)
            }
            if (existing && isEdited(name, existing)) {
              throw new Error('local copy was edited; remove it first to reinstall')
            }
            await placeSkill(name, { source, path: found.get(name)?.path ?? '', commit: tree.commit }, tree, scratch)
            installed.push({ name, status: 'installed' })
          } catch (error) {
            installed.push({ name, status: 'error', error: error instanceof Error ? error.message : String(error) })
          }
        }
        await shared.refresh()
        return { commit: tree.commit, available, installed, problems, needsSelection: false }
      })
    },

    async updateSkills(name, signal) {
      const records = name === undefined ? store.read().skills : (() => {
        const record = store.read().skills[name]
        if (!record) throw new Error(`/skills add did not install "${name}".`)
        return { [name]: record }
      })()
      const groups = Map.groupBy(Object.entries(records), ([, { source }]) => JSON.stringify(source))
      const results: { name: string; status: 'updated' | 'up-to-date' | 'missing' | 'edited' | 'error'; message: string }[] = []
      for (const group of groups.values()) {
        const source = group[0]?.[1].source
        if (!source) continue
        await withScratch(store, async (scratch) => {
          let tree: Snapshot
          try {
            tree = await snapshot(shared, source, scratch, signal)
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error)
            for (const [skill] of group) results.push({ name: skill, status: 'error', message: msg })
            return
          }
          const { found } = findSkills(tree)
          for (const [skill, record] of group) {
            const now = found.get(skill)
            const files = now && subtree(tree, now.path)?.files
            if (!files) results.push({ name: skill, status: 'missing', message: `No longer in ${describeSource(source)}` })
            // One that is gone is put back below.
            else if (digest(files) === record.digest && lstatSync(join(store.skillsFolder, skill), { throwIfNoEntry: false }) !== undefined) results.push({ name: skill, status: 'up-to-date', message: 'Up to date' })
            else if (isEdited(skill, record)) results.push({ name: skill, status: 'edited', message: 'Local copy was edited; remove and re-add to update' })
            else {
              await placeSkill(skill, { source, path: now.path, commit: tree.commit }, tree, scratch)
              results.push({ name: skill, status: 'updated', message: `Updated to ${tree.commit.slice(0, 12)}` })
            }
          }
        })
      }
      await shared.refresh()
      return { results }
    },

    async removeSkill(name, force = false) {
      const record = store.read().skills[name]
      if (!record) throw new Error(`/skills add did not install "${name}".`)
      if (isEdited(name, record) && !force) {
        return { removed: false, needsConfirm: true, message: `"${name}" was edited after installation. Delete it with your changes?` }
      }
      await store.update((state) => {
        rmSync(join(store.skillsFolder, name), { recursive: true, force: true })
        delete state.skills[name]
      })
      await shared.refresh()
      return { removed: true, message: `Removed "${name}".` }
    },
  }
}
