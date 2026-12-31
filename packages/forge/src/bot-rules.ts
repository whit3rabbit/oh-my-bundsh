/** What the bot account never sends, whoever asks. The model's text and files were made while it read words of strangers. */
import { quickAction, reveal } from './text.ts'

/**
 * Keys by their published formats. The engine has such a list too, but compiled only into its page. None may start inside
 * a word, which also keeps the time linear: a long run of letters is looked at from its start only.
 */
const KEYS = new RegExp([
  String.raw`-----BEGIN [A-Za-z ]{0,40}PRIVATE KEY`,
  // An address with a password.
  String.raw`:\/\/[^\s/:@?#]{1,200}:[^\s/@?#]{1,200}@`,
  String.raw`(?<![\w-])(?:${[
    // Without a digit it is a name with hyphens.
    String.raw`sk-(?=[A-Za-z_-]{0,200}\d)[\w-]{20,}`, 'AIza[\\w-]{35,}', 'gh[opusr]_[A-Za-z0-9]{36,}', 'github_pat_\\w{22,}', 'gl(?:pat|oas|dt|rt|rtr|cbt|ptt|ft|soat|agent|imt|ffct)-[\\w-]{20,}', 'npm_[A-Za-z0-9]{36,}', 'hf_[A-Za-z0-9]{30,}',
    'A[KS]IA[A-Z0-9]{16}(?![A-Z0-9])', 'xox[abeprs]-[A-Za-z0-9-]{10,}', '[rs]k_(?:live|test)_[A-Za-z0-9]{16,}', 'whsec_[A-Za-z0-9]{24,}',
    String.raw`eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}`,
  ].join('|')})`,
].join('|'), 'gu')

/** Folders and files that decide what CI, Git, an editor or an agent runs, or who must review. Compared by `fold()`. */
const FOLDERS = new Set([
  '.github', '.gitlab', '.gitea', '.forgejo', '.circleci', '.buildkite', '.woodpecker', '.teamcity', '.azure-pipelines',
  '.husky', '.githooks', '.git-hooks', '.vscode', '.idea', '.devcontainer', '.zed',
  '.claude', '.claude-plugin', '.agents', '.codex', '.cursor', '.gemini', '.windsurf', '.continue', '.roo', '.clinerules', '.opencode', '.kiro', '.junie', '.amazonq', '.dsh', '.bundsh', '.git',
])
const FILES = new Set([
  'codeowners',
  'jenkinsfile', 'appveyor.yml', '.appveyor.yml', 'bitbucket-pipelines.yml', 'cloudbuild.yaml', 'cloudbuild.yml', 'buildspec.yml',
  '.gitattributes', '.gitmodules', '.gitconfig', '.lfsconfig', '.envrc',
  'agents.md', 'agents.override.md', 'claude.md', 'claude.local.md', 'gemini.md', 'copilot-instructions.md', 'skill.md', '.cursorrules', '.windsurfrules', '.clinerules', '.roorules', '.mcp.json', 'mcp.json',
])
const STARTS = ['.gitlab-ci', 'azure-pipelines', '.travis.', '.drone.', '.woodpecker.', '.cirrus.', '.pre-commit-config.', 'lefthook', '.lefthook', '.huskyrc', '.aider.', '.lintstagedrc', 'jenkinsfile.']

/**
 * Names that macOS and Windows take for the same get the same text. Lower case alone is not enough: both open `.hu\u017fky`
 * as `.husky`. It may join more names than they do, which only refuses more.
 */
const fold = (path: string): string => path.normalize('NFKC').toUpperCase().toLowerCase().normalize('NFKC')

/** Whether a file can start programs, or tell an agent what to do, once it is on the host. */
export function isProtected(path: string): boolean {
  const parts = fold(path).split('/')
  const name = parts.at(-1)!
  return parts.some(part => FOLDERS.has(part)) || FILES.has(name) || STARTS.some(start => name.startsWith(start))
}

/**
 * A name that is another one on Windows, or looks like another one: a dot or space at the end is dropped there, a colon
 * starts a stream of the file, `GITHUB~1` is the short name of `.github`, and nobody sees a joiner.
 */
const DISGUISED = /[.\s]$|:|^[^.]{1,6}~\d|\p{Default_Ignorable_Code_Point}/u

/** A path as the hosts take it, which leads nowhere else on any system. */
export const isPath = (path: string): boolean => path.length <= 1_000 && reveal(path) === path && !/[\\\n\t]/u.test(path) && path.split('/').every(part => part !== '' && !DISGUISED.test(part))

/** Whether `text` has something that looks like a key and is not in `known`. */
export function hasKey(text: string, token: string, known = ''): boolean {
  if (text.includes(token)) return true
  const old = new Set(known.match(KEYS))
  return text.match(KEYS)?.some(key => !old.has(key)) ?? false
}

const MAX_TITLE = 250
const MAX_BODY = 50_000

/**
 * It cannot know the commands of other bots, such as `@dependabot merge`, so the page warns about those.
 * @throws why a title or text is not sent.
 */
export function checkText(token: string, body: string, title?: string): void {
  if (title !== undefined) {
    if (title.trim() === '' || title.length > MAX_TITLE || /[\r\n]/u.test(title)) throw new Error(`The title must be one line of at most ${MAX_TITLE} characters.`)
  } else if (body.trim() === '') throw new Error('Write something first.')
  if (body.length > MAX_BODY) throw new Error(`The text may have at most ${MAX_BODY.toLocaleString('en-US')} characters.`)
  for (const text of [title ?? '', body]) {
    // On every host, because a text can be copied from one to another.
    const command = quickAction(text)
    if (command !== undefined) throw new Error(`GitLab would run this line as a command: ${JSON.stringify(command.slice(0, 80))}. Change it.`)
    if (hasKey(text, token)) throw new Error('The text has something in it that looks like a key or a password. Remove it.')
  }
}
