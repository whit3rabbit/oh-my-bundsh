/** Global external-agent skill provider and agent-scoped shadow provider for disabled skills/sources. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SkillCandidate, SkillDefinition, SkillProviderControl } from '@deepseek-ai/dsh-skill'
import { isSkillName } from '@deepseek-ai/dsh-skill'
import { parseFrontmatter, readServedSkill, replaceDisabledNativeSkills, scanExternalSkillsForCwd, type RawDiscovered, type RootSpec } from './discovery.ts'
import { offSources, type ManagerStore } from './store.ts'
import type { ManagerStateFile, MarketplaceBridge } from './types.ts'

const EXTERNAL_PROVIDER = 'bundsh-skills-manager-external'
const SHADOW_PROVIDER = 'bundsh-skills-manager-off'

function candidateOf(item: RawDiscovered, provider: string): SkillCandidate {
  return {
    name: item.name,
    description: item.description,
    ...item.whenToUse !== undefined && { whenToUse: item.whenToUse },
    path: item.path,
    invocation: { modelInvocable: item.modelInvocable, userInvocable: item.userInvocable },
    source: 'custom',
    provider,
    resourceBase: { kind: 'directory', path: item.folder },
    rank: item.root.rank,
    locator: { path: item.path, folder: item.folder, root: item.root },
  }
}

function definitionOf(candidate: SkillCandidate): SkillDefinition | undefined {
  const loc = candidate.locator as { path?: string; folder: string; root: RootSpec } | undefined
  if (!loc?.path) return undefined
  try {
    const raw = readServedSkill(loc.root, loc.path)
    if (raw === undefined) return undefined
    const parsed = parseFrontmatter(raw)
    return {
      name: candidate.name,
      description: candidate.description,
      ...candidate.whenToUse !== undefined && { whenToUse: candidate.whenToUse },
      path: loc.path,
      invocation: candidate.invocation,
      source: candidate.source,
      provider: candidate.provider,
      resourceBase: { kind: 'directory', path: loc.folder },
      content: parsed.body.trim(),
      metadata: parsed.data,
    }
  } catch {
    return undefined
  }
}

export class SkillsManagerProvider {
  private externalControl: SkillProviderControl | undefined
  private readonly shadowControls = new Map<SkillProviderControl, () => void>()
  private bridge: MarketplaceBridge | undefined
  /** The engine may have kept a list made while every source was off, because the settings file could not be read. */
  private servedUnknown = false

  constructor(
    private readonly ctx: Context,
    private readonly store: ManagerStore,
  ) {
    ctx.effect(() => ctx.skills.registerProvider((control) => {
      this.externalControl = control
      return {
        name: EXTERNAL_PROVIDER,
        list: ({ cwd, hostIsOnlyMachine }) => {
          if (hostIsOnlyMachine) return Promise.resolve([])
          const disabledSources = offSources(this.readState())
          const discovered = scanExternalSkillsForCwd(cwd, disabledSources)
          return Promise.resolve(discovered
            .filter(item => !item.error)
            .map(item => candidateOf(item, EXTERNAL_PROVIDER)))
        },
        get: candidate => Promise.resolve(definitionOf(candidate)),
      }
    }), 'bundsh-skills-manager: external provider')

    ctx.on('agent/created', ({ agent }) => {
      this.attachShadow(agent)
      return undefined
    })

    const agents = ctx.get('agents') as { list?: () => Agent[] } | undefined
    if (agents?.list) {
      for (const agent of agents.list()) this.attachShadow(agent)
    }

    ctx.effect(() => () => {
      for (const dispose of this.shadowControls.values()) dispose()
      this.shadowControls.clear()
    }, 'bundsh-skills-manager: shadow providers')
  }

  private readState(): ManagerStateFile {
    const state = this.store.read()
    if (this.store.problem?.lastKnown === false) this.servedUnknown = true
    return state
  }

  /** Nothing watches the settings file, so a user who repaired it gets the skills back when the page asks again. */
  noticeRepair(): void {
    if (!this.servedUnknown) return
    this.store.read()
    if (this.store.problem?.lastKnown === false) return
    this.servedUnknown = false
    this.invalidate()
  }

  private migration: Promise<void> = Promise.resolve()

  setBridge(bridge: MarketplaceBridge | undefined): void {
    this.bridge = bridge
    if (bridge) {
      this.migration = this.migration.then(async () => {
        const localDisabled = this.store.read().disabledSkills.filter(isSkillName)
        if (localDisabled.length === 0) return
        const migrated: string[] = []
        for (const name of localDisabled) {
          // Re-check in case the user toggled this skill concurrently while migration ran.
          if (!this.store.read().disabledSkills.includes(name)) continue
          try {
            await bridge.setSkillDisabled(name, true)
            migrated.push(name)
          } catch {
            // Keep failed entries locally disabled so we retry rather than re-enabling them silently.
          }
        }
        if (migrated.length > 0) {
          await this.store.update((state) => {
            state.disabledSkills = state.disabledSkills.filter(name => !migrated.includes(name))
          }).catch(() => {})
        }
        this.invalidate()
      })
    }
    this.invalidate()
  }

  private attachShadow(agent: Agent): void {
    const skills = agent.ctx.get('skills')
    if (!skills) return
    let own: SkillProviderControl | undefined
    const dispose = skills.registerProvider((control) => {
      own = control
      return {
        name: SHADOW_PROVIDER,
        list: ({ cwd, hostIsOnlyMachine }) => {
          const state = this.readState()
          const hidden = new Set<string>(state.disabledSkills.filter(isSkillName))
          // When marketplace bridge is absent, shadow disabled skills directly here.
          // Even when bridge is present, a source that is off as a whole is handled here.
          const served: SkillCandidate[] = []
          const disabledSources = offSources(state)
          if (disabledSources.size > 0 && !hostIsOnlyMachine) {
            for (const [name, item] of replaceDisabledNativeSkills(cwd, disabledSources)) {
              if (!isSkillName(name) || hidden.has(name)) continue
              // Its own rank, so that the marketplace's entry for a skill that is off, at 0, still wins.
              if (item) served.push(candidateOf(item, SHADOW_PROVIDER))
              else hidden.add(name)
            }
          }
          return Promise.resolve([...served, ...[...hidden].filter(isSkillName).map((name): SkillCandidate => ({
            name,
            description: 'Disabled in Skills Manager',
            invocation: { modelInvocable: false, userInvocable: false },
            source: 'custom',
            provider: SHADOW_PROVIDER,
            rank: 0,
            locator: name,
          }))])
        },
        get: candidate => Promise.resolve(definitionOf(candidate)),
      }
    })
    if (!own) {
      dispose()
      return
    }
    const control = own
    this.shadowControls.set(control, dispose)
    control.signal.addEventListener('abort', () => {
      this.shadowControls.delete(control)
    }, { once: true })
  }

  invalidate(): void {
    this.externalControl?.invalidate()
    for (const control of this.shadowControls.keys()) control.invalidate()
    try {
      (this.ctx as unknown as { emit?: (event: string, ...args: unknown[]) => void }).emit?.('commands/change')
    } catch { /* ignore */ }
    try {
      const sessions = this.ctx.get('sessions') as { list?: () => { id?: string; header?: { id?: string; agentPreset?: string } }[] } | undefined
      const emit = (this.ctx as unknown as { emit?: (event: string, ...args: unknown[]) => void }).emit
      if (sessions?.list && emit) {
        for (const session of sessions.list()) {
          const id = session.id ?? session.header?.id
          const preset = session.header?.agentPreset
          if (id && preset) emit('agent-preset/selected', id, preset)
        }
      }
    } catch { /* ignore */ }
  }

  /** Toggle a skill's enabled state, delegating to @bundsh/marketplace when available so /skills stays in sync. */
  async toggleSkill(name: string, enabled: boolean): Promise<void> {
    if (this.bridge) {
      if (enabled) {
        // Ensure a stale local shadow entry never keeps the skill hidden. First, because it can be refused.
        await this.store.update((state) => {
          state.disabledSkills = state.disabledSkills.filter(item => item !== name)
        })
      }
      await this.bridge.setSkillDisabled(name, !enabled)
    } else {
      await this.store.update((state) => {
        state.disabledSkills = enabled
          ? state.disabledSkills.filter(item => item !== name)
          : [...new Set([...state.disabledSkills, name])]
      })
    }
    this.invalidate()
  }
}
