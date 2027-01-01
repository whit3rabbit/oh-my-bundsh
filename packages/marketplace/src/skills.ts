/** The skills of installed plugins, the switch that hides any skill, and /skills. */
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { isSkillName, type SkillCandidate, type SkillProviderControl } from '@deepseek-ai/dsh-skill'
import { describeSource, parseSource } from './catalog.ts'
import { digest, readFolder, subtree, write, type Snapshot } from './download.ts'
import { sayFor } from './language.ts'
import { checkSkill, plain, renderSkill, type Plugin, type SkillPart } from './plugin.ts'
import { ask, register, snapshot, withScratch, type Shared } from './shared.ts'
import type { SkillRecord } from './state.ts'

const PROVIDER = 'bundsh-marketplace'
const HIDDEN = 'bundsh-marketplace-off'
/** After every folder of the user's own, which start at 100 and end at 500, and before the engine's skills at 600. */
const RANK = 550
const MAX_CHOICES = 30

const USAGE = [
  '/skills: list the skills of this session',
  '/skills add <source> [name…]: install skills from owner/repo, a Git URL or a folder',
  '/skills remove <name>, /skills update [name]: for those you added',
  '/skills enable <name>, /skills disable <name>: for any skill',
].join('\n')

export class Skills {
  private plugins: Plugin[] = []
  private disabled: string[] = []
  private control: SkillProviderControl | undefined
  private readonly hiders = new Map<SkillProviderControl, () => void>()
  /** Slash commands, which win over a skill of the same name. */
  private readonly commands = new Set<string>()

  constructor(ctx: Context) {
    ctx.skills.registerProvider((control) => {
      this.control = control
      return {
        name: PROVIDER,
        // The files are on this computer, where such a session's tools cannot read them.
        list: ({ hostIsOnlyMachine }) => Promise.resolve(hostIsOnlyMachine ? [] : [...this.names()].map(([name, found]) => this.candidate(name, found))),
        get: ({ name }) => {
          const found = this.names().get(name)
          return Promise.resolve(found && { ...this.candidate(name, found), content: renderSkill(found.part, name, found.plugin) })
        },
      }
    })
    ctx.on('agent/created', ({ agent }) => {
      const before = this.commands.size
      for (const { name } of ctx.commands.list(agent)) this.commands.add(name)
      if (this.commands.size !== before) this.control?.invalidate()
      this.hideFrom(agent)
      return undefined
    })
    const existingAgents = (ctx.get('agents') as { list?: () => Agent[] } | undefined)?.list?.() ?? []
    for (const agent of existingAgents) this.hideFrom(agent)
    ctx.effect(() => () => { for (const dispose of this.hiders.values()) dispose() }, 'bundsh-marketplace: hidden skills')
  }

  /**
   * The nearest scope wins a name, whatever its source. So an entry in the agent's own scope that nobody can use hides
   * a skill without touching the user's files.
   */
  private hideFrom(agent: Agent): void {
    let own: SkillProviderControl | undefined
    const dispose = agent.ctx.get('skills')?.registerProvider((control) => {
      own = control
      return {
        name: HIDDEN,
        list: () => Promise.resolve(this.disabled.filter(isSkillName).map((name): SkillCandidate => ({
          name, description: 'Switched off with /skills disable', invocation: { modelInvocable: false, userInvocable: false },
          source: 'custom', provider: HIDDEN, rank: 0, locator: name,
        }))),
        get: () => Promise.resolve(undefined),
      }
    })
    if (!own || !dispose) return
    const control = own
    this.hiders.set(control, dispose)
    control.signal.addEventListener('abort', () => { this.hiders.delete(control) }, { once: true })
  }

  update(plugins: Plugin[], disabled: string[]): void {
    this.plugins = plugins
    this.disabled = disabled
    this.control?.invalidate()
    for (const control of this.hiders.keys()) control.invalidate()
  }

  /** Every skill by the name it has here. A name that is taken gets the plugin's name in front. */
  names(): Map<string, { plugin: Plugin; part: SkillPart }> {
    const names = new Map<string, { plugin: Plugin; part: SkillPart }>()
    for (const plugin of this.plugins) {
      const prefix = (plugin.id.split('@')[0] ?? '').toLowerCase().replace(/[^a-z0-9]+/gu, '-')
      for (const part of plugin.skills) {
        const prefixed = `${prefix}-${part.name}`
        const truncated = prefix.length > 0 && prefixed.length > 64
          ? `${prefix.slice(0, Math.max(1, 64 - 1 - part.name.length)).replace(/-+$/u, '')}-${part.name}`
          : prefixed
        const name = [part.name, truncated].find(candidate => isSkillName(candidate) && !names.has(candidate) && !this.commands.has(candidate))
        if (name !== undefined) names.set(name, { plugin, part })
      }
    }
    return names
  }

  private candidate(name: string, { plugin, part }: { plugin: Plugin; part: SkillPart }): SkillCandidate {
    return {
      name, description: part.description, path: part.file, invocation: { modelInvocable: part.model, userInvocable: part.user },
      source: 'custom', provider: PROVIDER, resourceBase: { kind: 'directory', path: part.command ? plugin.root : part.folder }, rank: RANK, locator: name,
    }
  }
}

export function registerSkillsCommand(shared: Shared, skills: Skills, agentsHome: string): void {
  const { ctx, store } = shared

  /** Every folder that the engine reads skills from. */
  function folders(cwd: string): string[] {
    let project = cwd
    while (!existsSync(join(project, '.git')) && project !== dirname(project)) project = dirname(project)
    if (!existsSync(join(project, '.git'))) project = cwd
    return [join(project, '.dsh/skills'), join(project, '.agents/skills'), store.skillsFolder, join(agentsHome, 'skills')]
  }

  function ignored(cwd: string): string[] {
    return folders(cwd).filter(folder => statSync(folder, { throwIfNoEntry: false })?.isDirectory()).flatMap(folder => readdirSync(folder).flatMap((name) => {
      const file = join(folder, name, 'SKILL.md')
      if (!existsSync(file)) return []
      const result = checkSkill(readFileSync(file, 'utf8'))
      return 'problem' in result ? [`- ${plain(file)}: ${plain(result.problem)}`] : []
    }))
  }

  /** The skill folders of a source that the engine can read, by name, and what is wrong with the others. */
  function find({ files }: Snapshot): { found: Map<string, { path: string; description: string }>; problems: string[] } {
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

  /** Put one skill in place. Fails when the folder there is not one that /skills add made. */
  async function place(name: string, record: Omit<SkillRecord, 'digest'>, tree: Snapshot, scratch: string): Promise<void> {
    const files = subtree(tree, record.path)?.files ?? new Map()
    write(files, join(scratch, name))
    const target = join(store.skillsFolder, name)
    mkdirSync(store.skillsFolder, { recursive: true })
    await store.update((state) => {
      if (lstatSync(target, { throwIfNoEntry: false }) !== undefined && !state.skills[name]) throw new Error(`${target} is already there, and /skills did not put it there.`)
      rmSync(target, { recursive: true, force: true })
      renameSync(join(scratch, name), target)
      state.skills[name] = { ...record, digest: digest(files) }
    })
  }

  const edited = (name: string, record: SkillRecord): boolean => {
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

  function added(name: string): SkillRecord {
    const record = store.read().skills[name]
    if (!record) throw new Error(`/skills add did not install "${name}". You can hide it with /skills disable ${name}.`)
    return record
  }

  register(ctx, 'skills', 'List, install, update and switch off skills', USAGE, {
    async add([from, ...names], { agent, signal }) {
      if (from === undefined) throw new Error(USAGE)
      const cwd = await ctx.workingDirectory.ensure(agent, signal)
      const source = parseSource(from, cwd)
      return withScratch(store, async (scratch) => {
        const tree = await snapshot(shared, source, scratch, signal)
        const { found, problems } = find(tree)
        const trouble = problems.length === 0 ? '' : `\nNot usable:\n${problems.map(problem => `- ${plain(problem)}`).join('\n')}`
        if (found.size === 0) throw new Error(`${from} has no skill that bundsh can read. It looks for SKILL.md at the top, in skills/<name> and in <name>.${trouble}`)
        const all = [...found.keys()]
        let chosen = names.includes('all') ? all : names
        if (names.length === 0 && all.length > MAX_CHOICES) throw new Error(`${from} has ${all.length} skills. Name those you want, or "all": ${all.join(', ')}`)
        if (names.length === 0) {
          chosen = all.length === 1 ? all : await ask(ctx, agent, signal, {
            question: sayFor(ctx)('skillsQuestion', { source: from }), multiSelect: true,
            options: [...found].map(([label, { description }]) => ({ label, description: plain(description).slice(0, 200) })),
          })
          if (chosen.length === 0) return 'Nothing was installed.'
        }
        const missing = chosen.filter(name => !found.has(name))
        if (missing.length > 0) throw new Error(`${from} has no skill ${missing.join(', ')}. It has: ${all.join(', ')}.${trouble}`)
        const lines: string[] = []
        for (const name of chosen) {
          const existing = store.read().skills[name]
          try {
            if (existing && describeSource(existing.source) !== describeSource(source)) throw new Error(`already installed from ${describeSource(existing.source)}`)
            if (existing && edited(name, existing)) throw new Error('you changed the installed copy, so it stays as it is')
            await place(name, { source, path: found.get(name)?.path ?? '', commit: tree.commit }, tree, scratch)
            lines.push(`- ${name}: installed`)
          } catch (error) { lines.push(`- ${name}: ${(error as Error).message}`) }
        }
        await shared.refresh()
        return `${lines.join('\n')}\nCommit ${tree.commit.slice(0, 12)}, in ${store.skillsFolder}.${trouble}`
      })
    },
    async remove([name], { agent, signal }) {
      if (name === undefined) throw new Error(USAGE)
      const record = added(name)
      const say = sayFor(ctx)
      if (edited(name, record) && !(await ask(ctx, agent, signal, {
        question: say('skillDelete', { name }), options: [{ label: say('skillDeleteYes') }, { label: say('skillDeleteNo') }],
      })).includes(say('skillDeleteYes'))) return `${name} stays.`
      await store.update((state) => {
        rmSync(join(store.skillsFolder, name), { recursive: true, force: true })
        delete state.skills[name]
      })
      await shared.refresh()
      return `Removed ${name}.`
    },
    async update([name], { signal }) {
      const records = name === undefined ? store.read().skills : { [name]: added(name) }
      const groups = Map.groupBy(Object.entries(records), ([, { source }]) => JSON.stringify(source))
      if (groups.size === 0) return 'No skills to update. This is for those that /skills add installed.'
      const lines: string[] = []
      for (const group of groups.values()) {
        const source = group[0]?.[1].source
        if (!source) continue
        await withScratch(store, async (scratch) => {
          let tree: Snapshot
          try { tree = await snapshot(shared, source, scratch, signal) } catch (error) {
            lines.push(...group.map(([skill]) => `- ${skill}: ${(error as Error).message}`))
            return
          }
          const { found } = find(tree)
          for (const [skill, record] of group) {
            const now = found.get(skill)
            const files = now && subtree(tree, now.path)?.files
            if (!files) lines.push(`- ${skill}: no longer in ${describeSource(source)}, so it stays as it is`)
            // One that is gone is put back below.
            else if (digest(files) === record.digest && lstatSync(join(store.skillsFolder, skill), { throwIfNoEntry: false }) !== undefined) lines.push(`- ${skill}: up to date`)
            else if (edited(skill, record)) lines.push(`- ${skill}: there is a new version, but you changed your copy. Remove it and add it again to take the new one`)
            else {
              await place(skill, { source, path: now.path, commit: tree.commit }, tree, scratch)
              lines.push(`- ${skill}: updated to ${tree.commit.slice(0, 12)}`)
            }
          }
        })
      }
      await shared.refresh()
      return lines.join('\n')
    },
    enable: ([name]) => toggle(name, true),
    disable: ([name], invocation) => toggle(name, false, invocation.agent),
  }, async (_, { agent, signal }) => {
    const cwd = await ctx.workingDirectory.ensure(agent, signal)
    const listed = await ctx.skills.list({ cwd, scope: agent, signal })
    const { skills: records } = store.read()
    const names = skills.names()
    const lines = listed.filter(({ provider }) => provider !== HIDDEN).map(({ name, path, provider, invocation }) => {
      const record = records[name]
      const from = provider === PROVIDER ? `plugin ${names.get(name)?.plugin.id}` : record && path?.startsWith(store.skillsFolder) ? describeSource(record.source) : path ?? provider
      return `- ${name}${invocation.modelInvocable ? '' : ' (only you can start it)'}: ${from}`
    })
    const off = listed.filter(({ provider }) => provider === HIDDEN).map(({ name }) => name)
    const broken = ignored(cwd)
    return [
      `Skills in this session:\n${lines.join('\n') || '(none)'}`,
      ...off.length > 0 ? [`Switched off: ${off.join(', ')}`] : [],
      ...broken.length > 0 ? [`Ignored, because the engine cannot read them:\n${broken.join('\n')}`] : [],
    ].join('\n\n')
  })

  async function toggle(name: string | undefined, on: boolean, agent?: Agent): Promise<string> {
    if (name === undefined) throw new Error(USAGE)
    const off = store.read().disabledSkills.includes(name)
    if (on && !off) return `${name} is not switched off.`
    // A name with a typing error would hide nothing, without a word.
    if (agent && !off && !(await ctx.skills.list({ cwd: await ctx.workingDirectory.ensure(agent, AbortSignal.timeout(10_000)), scope: agent })).some(skill => skill.name === name)) {
      throw new Error(`There is no skill "${name}".`)
    }
    await store.update((state) => { state.disabledSkills = on ? state.disabledSkills.filter(item => item !== name) : [...new Set([...state.disabledSkills, name])] })
    await shared.refresh()
    return on ? `${name} is on again.` : `${name} is off, in every project. /skills enable ${name} turns it on.`
  }
}
