/** Hands a token to the program that keeps it: `gh`, `glab`, `gt`, saved PAT store, or Git's credential store. */
import { verifyHostToken, type GitAuthManager } from './auth.ts'
import { userFile, RefusedError } from './git-config.ts'
import { said, type Programs, type Ran } from './run.ts'
import { hostOf, type ForgeKind, type TokenKind, type TokenMode } from './shared.ts'

export interface TokenRequest {
  readonly kind: TokenKind
  readonly host: string
  readonly username: string
  readonly token: string
  readonly git: boolean
  readonly mode?: TokenMode
}

/** The program that Git asks to keep a password for any host. */
export async function storeOf(programs: Programs): Promise<string | null> {
  const { stdout } = await programs.run('git', ['config', '--includes', '--get-all', 'credential.helper'])
  // An empty one drops those before it.
  return stdout.split('\n').slice(0, -1).reduce<string[]>((all, helper) => helper === '' ? [] : [...all, helper], []).at(-1) ?? null
}

/** `glab` keeps a wrong token too, in the place of the one that worked. So ask the host first. */
async function askGitLab(host: string, token: string): Promise<void> {
  await verifyHostToken('gitlab', host, token)
}

const programOf = (kind: ForgeKind): 'gh' | 'glab' | 'gt' => ({ github: 'gh', gitlab: 'glab', gitea: 'gt' } as const)[kind]

/** Whether a helper of Git is the one that `letGitUse()`, or the program itself, sets up. */
export const asks = (helper: string, program: 'gh' | 'glab' | 'gt'): boolean =>
  helper.startsWith('!') && new RegExp(`(?:^!|[/\\\\'])${program}(?:\\.exe)?'? auth git-credential$`, 'u').test(helper)

/** Have Git ask `gh`, `glab`, or `gt` for this host. `git config` is given the file, so that it is the one that the page names. */
async function letGitUse(programs: Programs, program: 'gh' | 'glab' | 'gt', host: string): Promise<void> {
  const path = (await programs.find(program))!.replaceAll('\\', '/')
  const key = `credential.https://${host}.helper`
  const file = userFile(programs)
  // The empty one first, so that Git asks no other program for this host.
  for (const args of [['--replace-all', key, ''], ['--add', key, `!'${path.replaceAll('\'', '\'\\\'\'')}' auth git-credential`]]) {
    const ran = await programs.run('git', ['config', '--file', file, ...args])
    if (ran.code !== 0) throw new RefusedError(`You are signed in, but Git's settings were not changed: ${said(ran)}`)
  }
}

export async function signIn(programs: Programs, request: TokenRequest, auth?: GitAuthManager): Promise<string> {
  const { kind, host, username, token, git, mode = 'cli' } = request
  if (hostOf(host, true) !== host) throw new RefusedError(`"${host}" is not a host name.`)
  if (!/^[\x21-\x7E]{8,4096}$/u.test(token)) throw new RefusedError('This does not look like a token. It must be one line without spaces.')
  /** A program may repeat the token in an error. Hidden before that is cut, or a part of it could stay. */
  const hidden = (text: string): string => text.replaceAll(token, '[token]')
  const checked = (ran: Ran, what: string): void => { if (ran.code !== 0) throw new RefusedError(`${what}: ${said({ ...ran, stdout: hidden(ran.stdout), stderr: hidden(ran.stderr) })}`) }

  if (kind === 'other') {
    if (!/^[^\p{Cc}]{1,200}$/u.test(username)) throw new RefusedError('Enter the user name for this host.')
    if (await storeOf(programs) === null) throw new RefusedError('Git has no credential store here, so it would forget the token at once. Set up a credential helper first, or use an SSH key.')
    const about = `protocol=https\nhost=${host}\nusername=${username}\n`
    checked(await programs.run('git', ['credential', 'approve'], { input: `${about}password=${token}\n\n` }), 'Git did not take the token')
    // It says nothing when no program kept it.
    const { stdout } = await programs.run('git', ['credential', 'fill'], { input: `${about}\n` })
    if (!stdout.split('\n').includes(`password=${token}`)) throw new RefusedError('Git\'s credential store did not keep the token.')
    return `Git uses this token for https://${host}. Nobody has checked yet whether the host accepts it.`
  }

  const messages: string[] = []
  let verifiedLogin: string | undefined

  if (mode === 'pat' || mode === 'both') {
    if (!auth) throw new RefusedError('The credential store is not ready yet.')
    const saved = await auth.savePat(kind, host, token, true)
    verifiedLogin = saved.login
    messages.push(`Saved PAT in bundsh for ${host}${verifiedLogin ? ` (@${verifiedLogin})` : ''}.`)
  }

  if (mode === 'cli' || mode === 'both') {
    const program = programOf(kind)
    if (await programs.find(program) === undefined) {
      if (mode === 'both') {
        messages.push(`${program} is not installed, so only the bundsh PAT was saved.`)
      } else {
        throw new RefusedError(`${program} is not installed. Install it first, choose "Saved PAT in bundsh", or choose "Other" to give the token only to Git.`)
      }
    } else {
      if (kind === 'gitlab' && verifiedLogin === undefined) await askGitLab(host, token)
      if (kind === 'gitea' && verifiedLogin === undefined) await verifyHostToken('gitea', host, token)
      const args = kind === 'github'
        ? ['auth', 'login', '--hostname', host, '--git-protocol', 'https', '--with-token']
        : kind === 'gitlab'
          ? ['auth', 'login', '--hostname', host, '--git-protocol', 'https', '--stdin']
          : ['--no-input', 'auth', 'login', '--host', `https://${host}`, '--with-token']
      checked(await programs.run(program, args, { input: `${token}\n`, timeout: 60_000 }), `${program} did not take the token`)
      if (git) await letGitUse(programs, program, host)
      if (mode === 'cli') {
        return `${program} is signed in to ${host}${git ? ', and Git uses that too' : ''}.`
      }
      messages.push(`${program} is signed in to ${host}${git ? ', and Git uses that too' : ''}.`)
    }
  }
  return messages.join(' ')
}

/** Take away only the helper that asks `program`. One that the user chose for this host stays. */
async function forgetHelper(programs: Programs, program: 'gh' | 'glab' | 'gt', host: string): Promise<boolean> {
  const [key, file] = [`credential.https://${host}.helper`, userFile(programs)]
  const { code, stdout } = await programs.run('git', ['config', '--file', file, '--null', '--get-all', key])
  if (code !== 0) return false
  const helpers = stdout.split('\0').slice(0, -1)
  const others = helpers.filter(helper => helper !== '' && !asks(helper, program))
  if (!helpers.some(helper => asks(helper, program))) return false
  // The empty one belongs to ours: it turned off the helpers for every host. Without others, those count again.
  const ran = await programs.run('git', ['config', '--file', file, '--unset-all', key, ...others.length > 0 ? [`[!/\\']${program}(\\.exe)?'? auth git-credential$`] : []])
  if (ran.code !== 0) throw new RefusedError(`You are signed out, but Git's settings were not changed: ${said(ran)}`)
  return true
}

/** Sign out from a CLI tool and/or remove its Git credential helper entry. */
export async function signOut(
  programs: Programs,
  kind: ForgeKind,
  host: string,
  options: { cli: boolean; gitHelper: boolean; pat?: boolean },
  auth?: GitAuthManager,
): Promise<string> {
  if (hostOf(host, true) !== host) throw new RefusedError(`"${host}" is not a host name.`)
  const notes: string[] = []
  const program = programOf(kind)
  if (options.pat && auth) {
    await auth.forgetPat(kind, host)
    notes.push(`Removed saved PAT for ${host}.`)
  }
  if (options.cli) {
    if (await programs.find(program) !== undefined) {
      const args = kind === 'gitea'
        ? ['--no-input', 'auth', 'logout', '--host', `https://${host}`, '--yes']
        : ['auth', 'logout', '--hostname', host]
      const ran = await programs.run(program, args, { timeout: 20_000 })
      if (ran.code === 0) notes.push(`Signed ${program} out of ${host}.`)
      else notes.push(`${program} logout: ${said(ran) || `exit ${ran.code}`}`)
    }
  }
  if (options.gitHelper && await forgetHelper(programs, program, host)) notes.push(`Git no longer asks ${program} for ${host}.`)
  return notes.join(' ') || `Nothing changed for ${host}.`
}

/** Server-side import of a detected trusted env var token into CLI / Saved PAT without touching the browser. */
export async function importEnvToken(
  programs: Programs,
  auth: GitAuthManager,
  params: { kind: ForgeKind; host: string; mode: TokenMode; git: boolean },
): Promise<string> {
  const match = auth.envTokenOf(params.kind, params.host)
  if (!match) throw new RefusedError(`No environment token is set for ${params.kind} (${params.host}).`)
  return signIn(programs, { ...params, username: '', token: match.token }, auth)
}
