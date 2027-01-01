/**
 * The MCP servers and hooks that a project brings in `.mcp.json` and `.claude`. Anyone who can write to the repository can
 * change them, the agent included. So the user is asked first, and the answer counts for one folder and exactly these
 * servers and hooks. What is allowed starts when a session opens. A question waits for the user's first message.
 */
import { createHash } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { McpClientHost, type McpConnectionStatusHandle } from '@deepseek-ai/dsh-mcp-client'
import type {} from '@deepseek-ai/dsh-tools'
import { sayFor } from './language.ts'
import { CONNECT_WAIT, hasKey, serverName, settingsOf } from './mcp.ts'
import { describePrograms, plain, readProject, secretsOf, type Plugin } from './plugin.ts'
import { ask, fenced } from './shared.ts'
import type { ProjectChoice, Store } from './state.ts'
import { inVm, offersVm, vmOf } from './vm.ts'

const CHOICES = { all: 'projectAll', vm: 'vmServers', servers: 'projectOnlyServers', hooks: 'projectOnlyHooks', none: 'projectNone' } as const

interface Loaded {
  digest: string
  choice: ProjectChoice
  /** With only what the user allowed. */
  plugin: Plugin
  servers: { name: string; prefix: string; dispose(): unknown; status?: McpConnectionStatusHandle }[]
  problems: string[]
  /** Whether the Linux VM was there. */
  vm: boolean
}

/** Of what would run. Other settings in the same files can change without a new question. */
const digestOf = ({ root, servers, hooks }: Plugin): string => createHash('sha256').update(JSON.stringify([root, servers, hooks])).digest('hex')

export class Projects {
  private readonly loaded = new WeakMap<Agent, Loaded>()
  private readonly busy = new WeakMap<Agent, Promise<unknown>>()

  constructor(private readonly ctx: Context, private readonly store: Store) {}

  /** What runs in this session. A child agent gets the hooks of its parent, which can hold it back, but not the servers. */
  of(agent: Agent): Plugin[] {
    let root: Agent | undefined = agent
    while (root?.session.header.origin === 'subagent' && root.session.header.parentSession !== undefined) root = this.ctx.agents.get(root.session.header.parentSession)
    const plugin = root && this.loaded.get(root)?.plugin
    return plugin === undefined ? [] : [plugin]
  }

  /**
   * Bring the session in line with the files and with what the user allowed.
   * @param asking - whether to ask the user: never, if the answer is not known, or always.
   * @returns whether something else runs now than before.
   */
  enter(agent: Agent, signal: AbortSignal, asking: 'never' | 'unknown' | 'always'): Promise<boolean> {
    // One after another, or the same server would start twice.
    const work = (this.busy.get(agent) ?? Promise.resolve()).then(() => this.update(agent, signal, asking))
    this.busy.set(agent, work.catch(() => undefined))
    return work
  }

  /** How the names of the project's tools start, for each server that is connected. */
  prefixes(agent: Agent): string[] {
    return (this.loaded.get(agent)?.servers ?? []).filter(({ status }) => status?.current().state === 'connected').map(({ prefix }) => prefix)
  }

  private async update(agent: Agent, signal: AbortSignal, asking: 'never' | 'unknown' | 'always'): Promise<boolean> {
    const before = this.loaded.get(agent)
    const plugin = await this.find(agent, signal)
    if (plugin === undefined) {
      await this.unload(agent)
      return before !== undefined
    }
    const digest = digestOf(plugin)
    const saved = this.store.read().projects[plugin.root]
    const same = before?.digest === digest ? before.choice : undefined
    let choice = asking === 'always' ? undefined : saved?.digest === digest ? saved.choice : same
    if (choice === undefined) {
      if (asking === 'never') return false
      // What was allowed before stops while the user decides, and stays off if nobody is there to ask.
      await this.unload(agent)
      choice = await this.question(agent, signal, plugin, digest)
    } else {
      // Those that wait for the Linux VM start once it is set up.
      if (same === choice && !(choice === 'vm' && before?.vm === false && vmOf(this.ctx) !== undefined)) return false
      await this.unload(agent)
    }
    const allowed: Plugin = choice === 'vm' ? inVm(plugin) : {
      ...plugin,
      servers: choice === 'all' || choice === 'servers' ? plugin.servers : {},
      hooks: choice === 'all' || choice === 'hooks' ? plugin.hooks : [],
    }
    const loaded: Loaded = { digest, choice, plugin: allowed, servers: [], problems: [], vm: vmOf(this.ctx) !== undefined }
    this.loaded.set(agent, loaded)
    await this.start(agent, loaded, signal)
    return true
  }

  /** For `/marketplace project`. */
  async describe(agent: Agent, signal: AbortSignal): Promise<string> {
    const plugin = await this.find(agent, signal)
    if (plugin === undefined) return 'This project has no MCP servers or hooks that bundsh can run, or this session may not run programs. bundsh looks in .mcp.json, .claude/settings.json and .claude/settings.local.json.'
    await this.enter(agent, signal, 'always')
    const { plugin: allowed, problems, servers } = this.loaded.get(agent) as Loaded
    const silent = servers.flatMap(({ name, status }) => {
      const now = status?.current()
      return status === undefined || now?.state === 'connected' ? [] : [`MCP server ${name} is not connected${now && 'lastError' in now && now.lastError !== undefined ? `: ${now.lastError}` : ''}`]
    })
    const unset = (await this.keys(allowed)).filter(({ set }) => !set).map(({ name }) => `The key ${name} is not set`)
    const notes = [...new Set([...problems, ...silent, ...unset])]
    const running = describePrograms(allowed)
    return [
      running.length === 0 ? `Nothing of ${plain(plugin.root)} runs.` : `Allowed in ${plain(plugin.root)}:\n${running.map(program => `- ${program}`).join('\n')}`,
      ...notes.length === 0 ? [] : [`Problems:\n${notes.map(problem => `- ${plain(problem)}`).join('\n')}`],
    ].join('\n')
  }

  private async find(agent: Agent, signal: AbortSignal): Promise<Plugin | undefined> {
    const { session } = agent
    if (session.header.origin === 'subagent' || this.ctx.workingDirectory.host(session) !== undefined) return undefined
    // A session without a shell was confined, for example to work on a stranger's text. It must not start programs this way.
    if (!['bash', 'pwsh'].some(name => agent.ctx.tools.getRegistration(name, agent) !== undefined)) return undefined
    const root = realpathSync(await this.ctx.workingDirectory.ensure(agent, signal))
    // The settings there are those of Claude Code for the user, not of a project.
    if (root === realpathSync(homedir())) return undefined
    const plugin = readProject(root)
    return describePrograms(plugin).length === 0 ? undefined : plugin
  }

  private keys(plugin: Plugin): Promise<{ name: string; set: boolean }[]> {
    return Promise.all(secretsOf(plugin).map(async name => ({ name, set: await hasKey(this.ctx, name) })))
  }

  private async question(agent: Agent, signal: AbortSignal, plugin: Plugin, digest: string): Promise<ProjectChoice> {
    const servers = Object.keys(plugin.servers).length > 0
    const hooks = plugin.hooks.length > 0
    const keys = await this.keys(plugin)
    const vm = offersVm(this.ctx, plugin)
    const say = sayFor(this.ctx)
    const [answer] = await ask(this.ctx, agent, signal, {
      question: say('projectQuestion'),
      detail: [
        `${say('projectFolder')}\n\n${fenced([plain(plugin.root)])}`,
        fenced(describePrograms(plugin, say)),
        ...servers ? [say('projectServers')] : [],
        ...hooks ? [say('projectHooks')] : [],
        ...vm ? [say('vmAbout')] : [],
        ...keys.length > 0 ? [`${say('projectKeys')}\n\n${fenced(keys.map(({ name, set }) => set ? name : say('projectKeyUnset', { name })))}`] : [],
        say('projectFiles'),
        ...plugin.leftOut.length > 0 ? [`${say('projectLeftOut')}\n\n${fenced(plugin.leftOut.map(plain))}`] : [],
      ].join('\n\n'),
      options: [
        { label: say('projectAll'), description: say('projectAllNote') },
        ...vm ? [{ label: say('vmServers'), description: say('vmServersNote') }] : [],
        ...servers && hooks ? [{ label: say('projectOnlyServers') }, { label: say('projectOnlyHooks') }] : [],
        { label: say('projectNone'), description: say('projectNoneNote') },
        { label: say('projectLater'), description: say('projectLaterNote') },
      ],
    }, say('projectHeader'))
    // Typed text and "ask me next time" match none. tests/locales.test.ts checks that no two labels are the same in a language.
    const choice = (Object.keys(CHOICES) as ProjectChoice[]).find(name => say(CHOICES[name]) === answer)
    await this.store.update(({ projects }) => {
      if (choice === undefined) delete projects[plugin.root]
      else projects[plugin.root] = { digest, choice }
    })
    return choice ?? 'none'
  }

  private async start(agent: Agent, loaded: Loaded, signal: AbortSignal): Promise<void> {
    const taken = new Set(this.ctx.get('mcpManager')?.list().map(({ name }) => name))
    const fail = (name: string, error: unknown): void => {
      const problem = `MCP server ${name}: ${error instanceof Error ? error.message : String(error)}`
      loaded.problems.push(problem)
      this.ctx.logger.warn(`marketplace: project ${loaded.plugin.root}: ${problem}`)
    }
    // Of its own, in the scope of this agent: no other session sees the tools, and the servers end with the session.
    const host = new McpClientHost(agent.ctx.isolate('mcpClientHost'))
    const starting = Object.entries(loaded.plugin.servers).map(async ([name, part]) => {
      try {
        const settings = await settingsOf(this.ctx, loaded.plugin, part)
        // The tools of a session hide global ones of the same name. A project must not take the place of a server of the user.
        const key = /^[\w-]{1,32}$/u.test(name) && !taken.has(name) ? name : serverName('project', name)
        const instance = host.mount(host.validate({ ...settings, serverName: key, expandTemplates: true } as Parameters<McpClientHost['validate']>[0], ['project', name]))
        const server: Loaded['servers'][number] = { name, prefix: `mcp__${key}__`, dispose: () => instance.dispose() }
        loaded.servers.push(server)
        server.status = await instance.ready
      } catch (error) { fail(name, error) }
    })
    if (starting.length === 0) return
    const { promise, resolve } = Promise.withResolvers<void>()
    const timer = setTimeout(resolve, CONNECT_WAIT)
    signal.addEventListener('abort', () => { resolve() }, { once: true })
    await Promise.race([Promise.all(starting), promise])
    clearTimeout(timer)
  }

  private async unload(agent: Agent): Promise<void> {
    const loaded = this.loaded.get(agent)
    this.loaded.delete(agent)
    await Promise.allSettled(loaded?.servers.map(async server => server.dispose()) ?? [])
  }
}
