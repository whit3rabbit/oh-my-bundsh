/** `transcribe`: the agent names an audio or video file of its workspace and gets the text. */
import type { Context } from '@deepseek-ai/cordis'
import { HarnessError } from '@deepseek-ai/dsh-error'
import type {} from '@deepseek-ai/dsh-fs'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-working-directory'
import type { Broker } from './broker.ts'
import type { Models } from './models.ts'
import { MAX_FILE_BYTES, MAX_FILE_SECONDS, modelOf } from './shared.ts'

/** A slow computer needs some minutes for half an hour of speech. */
const TIMEOUT_MS = 15 * 60_000

const DOWNLOAD = 'Only the user can download it, under Settings > Speech. Ask them to.'
/** What the page can answer, for the model. */
const REASONS: Readonly<Record<string, string>> = {
  noPage: 'Only an open bundsh page can decode audio, and none is open. Ask the user to open one.',
  pageClosed: 'The bundsh page that worked on it was closed. Try again while one is open.',
  empty: 'No speech was heard in the file.',
  unreadable: 'The browser cannot read the sound of this file. It may have none, or a format that the browser does not know.',
  tooLong: `The file is longer than ${MAX_FILE_SECONDS / 60} minutes. Split it first.`,
  modelMissing: `The language that the user speaks is not installed. ${DOWNLOAD}`,
}

const fail = (message: string, code: string): HarnessError => new HarnessError(message, code)

export function registerTool(ctx: Context, broker: Broker, models: Models): void {
  ctx.tools.register(defineTool({
    name: 'transcribe',
    description: `Turn the speech in an audio or video file of the workspace into text, on the user's computer. Up to ${MAX_FILE_SECONDS / 60} minutes and ${MAX_FILE_BYTES / 1024 / 1024} MB.`,
    parameters: {
      file_path: { type: 'string', required: true, description: 'The file, relative to the workspace or absolute.' },
      language: { type: 'string', description: 'What is spoken in it, such as en, zh-Hans or fr. Leave it out for the language that the user speaks.' },
    },
    timeoutMs: TIMEOUT_MS,
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { text: { type: 'string', required: true } } },
      render: (_args, { text }) => [{ type: 'text', text }],
    },
    async execute({ file_path: path, language }, exec): Promise<{ text: string }> {
      const { agent, signal } = exec
      const root = agent === undefined ? undefined : await ctx.workingDirectory.ensure(agent, signal)
      if (root === undefined) throw fail('transcribe needs a session with a workspace.', 'SPEECH_WORKSPACE_REQUIRED')
      if (language !== undefined) {
        const model = modelOf(language)
        if (model === undefined) throw fail(`There is no speech recognition for "${language}".`, 'SPEECH_LANGUAGE')
        if (!models.has(model)) throw fail(`The language "${language}" is not installed. ${DOWNLOAD}`, 'SPEECH_LANGUAGE')
      }
      // Before the file is read, which can be large.
      if (!broker.connected) throw fail(REASONS.noPage!, 'SPEECH_FAILED')
      const options = { cwd: root, ...signal && { signal } }
      const target = await ctx.fs.resolve(path, options)
      // Both are resolved, so a link that leads out of the workspace is outside.
      if (!ctx.fs.contains(await ctx.fs.resolve(root, options), target)) throw fail(`${path} is outside the workspace.`, 'SPEECH_FILE_OUTSIDE_WORKSPACE')
      const answer = await broker.transcribe(await ctx.fs.readBytes(target, signal, MAX_FILE_BYTES), language, signal)
      if ('text' in answer) return answer
      throw fail(REASONS[answer.error] ?? `The file could not be transcribed: ${answer.error}`, 'SPEECH_FAILED')
    },
  }))
}
