/** /memory, for what the user wants to do without leaving the chat. */
import type { Context } from '@deepseek-ai/cordis'
import type { CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-user-questions'
import { sayFor } from './language.ts'
import { projectOf, type Engine } from './project.ts'
import { GLOBAL, LIMITS, type Note } from './shared.ts'
import type { MemoryStore } from './store.ts'

const USAGE = 'Usage: /memory [add <text> | add global <text> | forget [global] <name> | clear project | clear global | off | on]'
const count = (number: number): string => number === 1 ? '1 note' : `${number} notes`

/** One line for the list, and the whole text if it does not fit there. */
function draftOf(text: string): { description: string; text: string } {
  const first = (text.split('\n')[0] as string).replace(/\s+/gu, ' ').trim()
  if (!text.includes('\n') && first.length <= LIMITS.description) return { description: first, text: '' }
  return { description: first.length <= LIMITS.description ? first : `${first.slice(0, LIMITS.description - 1).replace(/[\uD800-\uDBFF]$/u, '')}…`, text }
}

export function registerCommands(ctx: Context, engine: Engine, store: MemoryStore): void {
  async function run({ agent, rawInput, signal }: CommandInvocation): Promise<CommandResult> {
    const done = (text: string): CommandResult => ({ kind: 'success', text })
    const project = agent.session.header.origin === 'subagent' ? undefined : projectOf(engine, agent.session)
    if (!project) return { kind: 'error', text: 'This session belongs to no project, so it has no memory.' }
    const input = rawInput.trim()
    const [, verb = '', rest = ''] = /^(\S*)\s*([\s\S]*)$/u.exec(input) ?? []
    switch (verb) {
      case '': {
        const [here, everywhere] = [project.key, GLOBAL].map(key => store.list(key)) as [ReturnType<MemoryStore['list']>, ReturnType<MemoryStore['list']>]
        const total = here.notes.length + everywhere.notes.length
        const broken = here.broken.length + everywhere.broken.length
        return done([
          `Memory is ${store.isOff(project.key) ? 'off' : 'on'} in this project. ${count(here.notes.length)} for it, ${count(everywhere.notes.length)} for all projects.`,
          ...total > 0 ? ['', ...[...here.notes, ...everywhere.notes].slice(0, 20).map(({ key, name, description }: Note) => `- ${name}${key === GLOBAL ? ' (all projects)' : ''}: ${description}`)] : [],
          ...total > 20 ? [`... and ${total - 20} more.`] : [],
          '',
          `${broken > 0 ? `${broken === 1 ? '1 file' : `${broken} files`} could not be read. ` : ''}See, change and delete them in Settings > Memory. The files are in ${store.root}`,
        ].join('\n'))
      }
      case 'add': {
        const everywhere = /^global(?:\s+|$)/u.exec(rest)
        const text = rest.slice(everywhere?.[0].length ?? 0).trim()
        if (!text) return { kind: 'error', text: USAGE }
        const note = await store.save({ kind: 'user' }, everywhere ? GLOBAL : project.key, { ...draftOf(text), type: everywhere ? 'user' : 'project' }, everywhere ? {} : { path: project.path })
        return done(`Saved ${note.name} for ${everywhere ? 'all projects' : 'this project'}.`)
      }
      case 'forget': {
        const explicit = /^(project|global)\s+([\s\S]+)$/u.exec(rest)
        const scope = explicit?.[1] as 'project' | 'global' | undefined
        const name = (explicit ? explicit[2] : rest)?.trim() ?? ''
        if (!name) return { kind: 'error', text: USAGE }
        const matches = (scope === 'global' ? [GLOBAL] : scope === 'project' ? [project.key] : [project.key, GLOBAL])
          .flatMap(key => store.get(key, name) ?? [])
        if (matches.length === 0) return { kind: 'error', text: `There is no note named ${name}.` }
        if (matches.length > 1) return { kind: 'error', text: `There is a note named ${name} for this project and one for all projects. Use /memory forget project ${name} or /memory forget global ${name}.` }
        const [note] = matches as [Note]
        await store.remove({ kind: 'user' }, note.key, note.name, note.version)
        return done(`Deleted ${note.name} of ${note.key === GLOBAL ? 'all projects' : 'this project'}.`)
      }
      case 'clear': {
        if (rest !== 'project' && rest !== 'global') return { kind: 'error', text: USAGE }
        const key = rest === 'global' ? GLOBAL : project.key
        const { notes } = store.list(key)
        if (notes.length === 0) return done('There are no notes to delete.')
        const where = rest === 'global' ? 'all projects' : 'this project'
        const say = sayFor(ctx)
        const yes = say(notes.length === 1 ? 'deleteOne' : 'deleteMany', { count: notes.length })
        const question = say(
          rest === 'global'
            ? (notes.length === 1 ? 'clearGlobalOne' : 'clearGlobalMany')
            : (notes.length === 1 ? 'clearProjectOne' : 'clearProjectMany'),
          { count: notes.length },
        )
        if (await ask(say('clearHeader'), question, yes, say('cancel')) !== yes) return done('No note was deleted.')
        return done(`Deleted ${count(await store.clear(key))} for ${where}.`)
      }
      case 'on':
      case 'off':
        if (rest) return { kind: 'error', text: USAGE }
        await store.setProject(project.key, verb === 'on', project.path)
        return done(verb === 'on' ? 'Memory is on in this project.' : 'Memory is off in this project: nothing is read or saved, also not the notes for all projects. What this session already knows stays in it.')
      default: return { kind: 'error', text: USAGE }
    }

    async function ask(header: string, question: string, yes: string, cancel: string): Promise<string | undefined> {
      try {
        const { answers } = await ctx.userQuestions.ask({ agent, signal, questions: [{ id: 'memory', header, question, options: [{ label: yes }, { label: cancel }] }] })
        return answers[0]?.selected[0]
      } catch (error) {
        signal.throwIfAborted()
        ctx.logger.debug(`memory: not answered: ${String(error)}`)
        return undefined
      }
    }
  }

  ctx.commands.register({
    name: 'memory',
    description: 'What the agent remembers between sessions',
    input: { hint: '[add <text> | forget <name> | clear project | off]' },
    handler: invocation => run(invocation).catch((error: unknown) => {
      invocation.signal.throwIfAborted()
      return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
    }),
  })
}
