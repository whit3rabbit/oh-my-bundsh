/** Hands a token to the program that keeps it: `gh`, `glab` or Git's credential store. bundsh keeps no copy. */
import { userFile, RefusedError } from './git-config.ts'
import { said, type Programs, type Ran } from './run.ts'
import { hostOf, type TokenKind } from './shared.ts'

export interface TokenRequest { readonly kind: TokenKind; readonly host: string; readonly username: string; readonly token: string; readonly git: boolean }

/** The program that Git asks to keep a password for any host. */
export async function storeOf(programs: Programs): Promise<string | null> {
  const { stdout } = await programs.run('git', ['config', '--includes', '--get-all', 'credential.helper'])
  // An empty one drops those before it.
  return stdout.split('\n').slice(0, -1).reduce<string[]>((all, helper) => helper === '' ? [] : [...all, helper], []).at(-1) ?? null
}

/** `glab` keeps a wrong token too, in the place of the one that worked. So ask the host first. */
async function askGitLab(host: string, token: string): Promise<void> {
  const response = await fetch(`https://${host}/api/v4/user`, { headers: { 'PRIVATE-TOKEN': token }, redirect: 'manual', signal: AbortSignal.timeout(20_000) })
    .catch((error: unknown) => { throw new RefusedError(`${host} did not answer: ${error instanceof Error ? error.message : String(error)}`) })
  await response.body?.cancel()
  if (response.status === 401) throw new RefusedError(`${host} does not accept this token.`)
  if (response.status === 403) throw new RefusedError(`${host} knows this token, but it may not read your user. glab needs the scopes "api" and "write_repository".`)
  if (response.status !== 200) throw new RefusedError(`${host} answered ${response.status}. Is it a GitLab?`)
}

/** Have Git ask `gh` or `glab` for this host. `git config` is given the file, so that it is the one that the page names. */
async function letGitUse(programs: Programs, program: 'gh' | 'glab', host: string): Promise<void> {
  const path = (await programs.find(program))!.replaceAll('\\', '/')
  const key = `credential.https://${host}.helper`
  const file = userFile(programs)
  // The empty one first, so that Git asks no other program for this host.
  for (const args of [['--replace-all', key, ''], ['--add', key, `!'${path.replaceAll('\'', '\'\\\'\'')}' auth git-credential`]]) {
    const ran = await programs.run('git', ['config', '--file', file, ...args])
    if (ran.code !== 0) throw new RefusedError(`You are signed in, but Git's settings were not changed: ${said(ran)}`)
  }
}

export async function signIn(programs: Programs, { kind, host, username, token, git }: TokenRequest): Promise<string> {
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

  const program = kind === 'github' ? 'gh' : 'glab'
  if (await programs.find(program) === undefined) throw new RefusedError(`${program} is not installed. Install it first, or choose "Other" to give the token only to Git.`)
  if (kind === 'gitlab') await askGitLab(host, token)
  const how = kind === 'github' ? ['--with-token'] : ['--stdin']
  checked(await programs.run(program, ['auth', 'login', '--hostname', host, '--git-protocol', 'https', ...how], { input: `${token}\n`, timeout: 60_000 }), `${program} did not take the token`)
  if (git) await letGitUse(programs, program, host)
  return `${program} is signed in to ${host}${git ? ', and Git uses that too' : ''}.`
}
