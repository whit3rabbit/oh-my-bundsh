/** Everything here gets a home folder of its own as an argument. The settings, keys and keychain of this computer stay out of reach. */
import { beforeEach, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { buildClient } from '../scripts/build-git-settings.ts'
import { envHostOf, GitAuthManager, localCliHosts, patKeyOf, type Credentials } from '../packages/git-settings/src/auth.ts'
import { readEffective, readFile, repositoryFile, userFile, write } from '../packages/git-settings/src/git-config.ts'
import { deleteProfile, keepProfilesLast, listProfiles, saveProfile } from '../packages/git-settings/src/profiles.ts'
import { programs, type Programs } from '../packages/git-settings/src/run.ts'
import {
  hostOf, isKeyName, normalizeProfileDir, parseBool, pruneOf, pullChanges, pullOf,
  readExternalSshHosts, readSsh, signingChanges, signingOf, sshBlock, wrongValue, type State,
} from '../packages/git-settings/src/shared.ts'
import { allKeys, createKey, hosts, keys, pubOnlyKeys, saveHosts, test as testHost } from '../packages/git-settings/src/ssh.ts'
import { importEnvToken, signIn, signOut, storeOf } from '../packages/git-settings/src/token.ts'
import { freshEnv, open, packages, temp } from './helpers.ts'

const posix = process.platform !== 'win32'
const TOKEN = 'test-token-0123456789'
let home: string
let bin: string
let notes: string
let env: Record<string, string>
let run: Programs

beforeEach(() => {
  home = temp()
  bin = temp()
  notes = join(temp(), 'notes')
  const { SSH_AUTH_SOCK: _agent, GIT_CONFIG_GLOBAL: _file, ...inherited } = process.env as Record<string, string>
  env = { ...inherited, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: join(home, '.config'), GIT_CONFIG_NOSYSTEM: '1', GH_TOKEN: 'another' }
  run = programs(async () => [bin, process.env.PATH].join(delimiter), { home, env })
})

const git = async (...args: string[]): Promise<string> => {
  const ran = await run.run('git', args)
  if (ran.code !== 0) throw new Error(ran.stderr)
  return ran.stdout.trim()
}
/** A program that notes its arguments, its input and what it was told about tokens and telemetry. */
function fake(name: string, end = 'exit 0', dir = bin): void {
  writeFileSync(join(dir, name), `#!/bin/sh\n{ echo "${name} $*"; echo "input $(cat)"; echo "token \${GH_TOKEN-none} telemetry $GH_TELEMETRY $GLAB_SEND_TELEMETRY"; } >> '${notes}'\n${end}\n`)
  chmodSync(join(dir, name), 0o755)
}
const noted = (): string => existsSync(notes) ? readFileSync(notes, 'utf8') : ''

describe('settings', () => {
  test('go to the file of the user, and only what the page showed', async () => {
    const file = userFile(run)
    expect(file).toBe(join(home, '.gitconfig'))
    writeFileSync(file, '# mine\n[alias]\n\tco = checkout\n[user]\n\tname = Old\n')
    await write(run, file, { 'user.name': 'Ada', 'user.email': 'ada@example.com', 'pull.rebase': 'true', 'fetch.prune': null }, { 'user.name': 'Old' })
    expect(await readFile(run, file)).toEqual({ 'user.name': 'Ada', 'user.email': 'ada@example.com', 'pull.rebase': 'true' })
    expect(readFileSync(file, 'utf8')).toStartWith('# mine\n[alias]\n\tco = checkout\n')
    await write(run, file, { 'pull.rebase': null }, { 'pull.rebase': 'true' })
    expect(await readEffective(run)).toEqual({ 'user.name': 'Ada', 'user.email': 'ada@example.com' })
    const text = readFileSync(file, 'utf8')
    await expect(write(run, file, { 'user.email': 'b@example.com', 'user.name': 'Eve' }, { 'user.name': 'Old', 'user.email': 'ada@example.com' })).rejects.toThrow('changed elsewhere')
    await expect(write(run, file, { 'user.name': 'Eve', 'user.email': 'no' }, { 'user.name': 'Ada', 'user.email': 'ada@example.com' })).rejects.toThrow('not an email')
    expect(readFileSync(file, 'utf8')).toBe(text)
  })

  test('go to the second file of the user only when there is no first one, and through a link', () => {
    const second = join(home, '.config/git/config')
    mkdirSync(join(second, '..'), { recursive: true })
    writeFileSync(second, '')
    expect(userFile(run)).toBe(second)
    if (!posix) return
    symlinkSync(second, join(home, '.gitconfig'))
    expect(userFile(run)).toBe(second)
  })

  test('of a repository win over those of the user, also in a worktree', async () => {
    const repository = join(temp(), 'demo')
    await git('init', '-q', repository)
    const file = await repositoryFile(run, repository)
    expect(file).toBe(join(repository, '.git/config'))
    await write(run, userFile(run), { 'user.name': 'Ada', 'user.email': 'ada@example.com' }, {})
    await write(run, file, { 'user.email': 'work@example.com' }, {})
    expect(await readEffective(run, repository)).toMatchObject({ 'user.name': 'Ada', 'user.email': 'work@example.com' })
    await git('-C', repository, 'commit', '-q', '--allow-empty', '-m', 'x')
    expect(await git('-C', repository, 'log', '-1', '--format=%an <%ae>')).toBe('Ada <work@example.com>')
    await git('-C', repository, 'worktree', 'add', '-q', join(repository, '../tree'))
    expect(await repositoryFile(run, join(repository, '../tree'))).toBe(file)
    await expect(repositoryFile(run, temp())).rejects.toThrow('is not a Git repository')
  })

  test.skipIf(!posix)('of a repository are read without starting what it names', async () => {
    const repository = temp()
    await git('init', '-q', repository)
    fake('planted', 'exit 0', repository)
    for (const key of ['core.fsmonitor', 'core.sshCommand', 'core.pager', 'credential.helper', 'core.askPass', 'core.editor']) await git('-C', repository, 'config', key, join(repository, 'planted'))
    await repositoryFile(run, repository)
    await readEffective(run, repository)
    expect(noted()).toBe('')
  })

  test.each(['merge', 'rebase'])('of a repository can %s although those of the user stop', async (choice) => {
    const [server, mine, other] = [join(temp(), 'server'), join(temp(), 'mine'), join(temp(), 'other')]
    await write(run, userFile(run), { 'user.name': 'Ada', 'user.email': 'ada@example.com', 'init.defaultbranch': 'main', 'pull.ff': 'only' }, {})
    await git('init', '-q', '--bare', server)
    const commit = async (folder: string, name: string): Promise<void> => {
      writeFileSync(join(folder, name), name)
      await git('-C', folder, 'add', name)
      await git('-C', folder, 'commit', '-q', '-m', name)
    }
    await git('clone', '-q', server, mine)
    await commit(mine, 'first')
    await git('-C', mine, 'push', '-q', 'origin', 'HEAD')
    await git('clone', '-q', server, other)
    await commit(other, 'theirs')
    await git('-C', other, 'push', '-q', 'origin', 'HEAD')
    await commit(mine, 'ours')
    await expect(git('-C', mine, 'pull', '-q')).rejects.toThrow('fast-forward')
    await write(run, await repositoryFile(run, mine), pullChanges(choice, true), {})
    await git('-C', mine, 'pull', '-q', '--no-edit')
    expect((await git('-C', mine, 'log', '-1', '--format=%P')).split(' ')).toHaveLength(choice === 'merge' ? 2 : 1)
    expect(existsSync(join(mine, 'theirs'))).toBe(true)
  })

  test('refuse values that Git or a program would take for something else', () => {
    expect(wrongValue('user.name', 'Zoë O\'Neil')).toBeUndefined()
    for (const [key, value] of [['user.name', 'a\nb'], ['user.name', '--unset'], ['user.name', 'a <b>'], ['user.email', 'a b@c'], ['init.defaultbranch', 'a..b'], ['user.signingkey', '/etc/passwd'], ['user.signingkey', '~/.ssh/../x.pub'], ['gpg.format', 'x509'], ['commit.gpgsign', 'maybe']] as const) expect([key, wrongValue(key, value)]).toEqual([key, expect.any(String)])
  })
})

describe('SSH', () => {
  test('makes a key, lists only public halves, and never replaces one', async () => {
    await createKey(run, 'work', 'ada@example.com')
    const file = join(home, '.ssh/work')
    if (posix) expect([statSync(file).mode & 0o777, statSync(join(home, '.ssh')).mode & 0o777]).toEqual([0o600, 0o700])
    const secret = readFileSync(file, 'utf8')
    const [key, ...others] = keys(home)
    expect(others).toEqual([])
    expect(key).toEqual({ name: 'work', type: 'ssh-ed25519', comment: 'ada@example.com', publicKey: readFileSync(`${file}.pub`, 'utf8').trim(), fingerprint: expect.any(String) })
    expect((await run.run('ssh-keygen', ['-lf', `${file}.pub`])).stdout).toContain(key!.fingerprint)
    expect(JSON.stringify(key)).not.toContain('PRIVATE')
    await expect(createKey(run, 'work', 'x')).rejects.toThrow('already')
    expect(readFileSync(file, 'utf8')).toBe(secret)
    for (const name of ['../x', 'config', 'known_hosts', 'authorized_keys2', 'x.pub', '-f', '']) expect([name, isKeyName(name)]).toEqual([name, false])
  })

  test('puts the hosts first, keeps the rest of the file, and takes its part out again', async () => {
    await createKey(run, 'work', 'x')
    const file = join(home, '.ssh/config')
    const target = join(home, 'dotfiles-ssh')
    const mine = '# mine\nServerAliveInterval 33\nHost github.com\n  IdentityFile ~/.ssh/old\n  User bob\n'
    writeFileSync(posix ? target : file, mine, { mode: 0o640 })
    if (posix) symlinkSync(target, file)
    const revision = (): string => hosts(home).sshRevision
    saveHosts(home, [{ host: 'github.com', key: 'work' }], revision())
    expect(readFileSync(file, 'utf8')).toBe(sshBlock([{ host: 'github.com', key: 'work' }]) + mine)
    if (posix) expect([lstatSync(file).isSymbolicLink(), statSync(target).mode & 0o777]).toEqual([true, 0o640])
    // `-G` only prints what SSH would use.
    const said = async (host: string): Promise<string> => (await run.run('ssh', ['-G', '-F', file, host])).stdout
    const [github, other] = [await said('github.com'), await said('other.example')]
    expect(github).toMatch(/^identityfile ~\/\.ssh\/work$/mu)
    expect(github).toMatch(/^user bob$/mu)
    // What the user wrote for every host still counts for every host.
    for (const text of [github, other]) expect(text).toMatch(/^serveraliveinterval 33$/mu)
    expect(other).not.toContain('.ssh/work')
    expect(hosts(home).hosts).toEqual([{ host: 'github.com', key: 'work' }])

    expect(() => { saveHosts(home, [], 'old') }).toThrow('changed elsewhere')
    expect(() => { saveHosts(home, [{ host: '* !x', key: 'work' }], revision()) }).toThrow('not a host')
    expect(() => { saveHosts(home, [{ host: 'a.example', key: 'none' }], revision()) }).toThrow('no key')
    saveHosts(home, [], revision())
    expect(readFileSync(file, 'utf8')).toBe(mine)
    expect(() => readSsh(sshBlock([{ host: 'a', key: 'b' }]).replace('# bundsh: end\n', ''))).toThrow('missing')
  })

  test('keeps bytes that are not UTF-8', async () => {
    await createKey(run, 'work', 'x')
    const file = join(home, '.ssh/config')
    const mine = Buffer.from('# Andr\xE9\nHost old\n  User \xFC\n', 'latin1')
    writeFileSync(file, mine)
    saveHosts(home, [{ host: 'github.com', key: 'work' }], hosts(home).sshRevision)
    expect(readFileSync(file).subarray(-mine.length)).toEqual(mine)
    saveHosts(home, [], hosts(home).sshRevision)
    expect(readFileSync(file)).toEqual(mine)
  })

  test('lines for every host stay so when the user wrote a host above our part', async () => {
    await createKey(run, 'work', 'x')
    const file = join(home, '.ssh/config')
    for (const wanted of [[{ host: 'github.com', key: 'work' }], []]) {
      writeFileSync(file, `Host work\n  HostName w.example\n\n${sshBlock([{ host: 'github.com', key: 'work' }])}ServerAliveInterval 33\n`)
      saveHosts(home, wanted, hosts(home).sshRevision)
      expect((await run.run('ssh', ['-G', '-F', file, 'other.example'])).stdout).toMatch(/^serveraliveinterval 33$/mu)
    }
  })

  test('reads its part after an editor changed the line ends, and never drops a host that it cannot read', () => {
    const block = sshBlock([{ host: 'a.example', key: 'b' }, { host: 'c.example', key: 'd' }])
    const both = [{ host: 'a.example', key: 'b' }, { host: 'c.example', key: 'd' }]
    expect(readSsh(block.replaceAll('\n', '\r\n')).hosts).toEqual(both)
    expect(readSsh(block.replaceAll('  ', '\t')).hosts).toEqual(both)
    expect(() => readSsh(block.replace('IdentityFile ~/.ssh/b', 'IdentityFile /elsewhere/b'))).toThrow('was changed')
  })

  test.skipIf(!posix)('a broken file does not hide the others, and a link to nowhere stays', async () => {
    await createKey(run, 'work', 'x')
    writeFileSync(join(home, '.ssh/gone'), '')
    symlinkSync(join(home, 'nowhere'), join(home, '.ssh/gone.pub'))
    expect(keys(home).map(({ name }) => name)).toEqual(['work'])
    const file = join(home, '.ssh/config')
    symlinkSync(join(home, 'not-mounted'), file)
    expect(() => { saveHosts(home, [{ host: 'github.com', key: 'work' }], hosts(home).sshRevision) }).toThrow('leads nowhere')
    expect(lstatSync(file).isSymbolicLink()).toBe(true)
  })

  test.skipIf(!posix)('a test signs in anew, not over an open connection of another key', async () => {
    fake('ssh', 'echo hi')
    expect(await testHost(run, 'github.com')).toEqual({ ok: true, message: 'hi' })
    expect(noted()).toContain('-o ControlMaster=no -o ControlPath=none')
  })

  test('signs commits with a key', async () => {
    await createKey(run, 'work', 'ada@example.com')
    await write(run, userFile(run), { 'user.name': 'Ada', 'user.email': 'ada@example.com', 'gpg.format': 'ssh', 'user.signingkey': '~/.ssh/work.pub', 'commit.gpgsign': 'true' }, {})
    const repository = temp()
    await git('init', '-q', repository)
    await git('-C', repository, 'commit', '-q', '--allow-empty', '-m', 'x')
    expect(await git('-C', repository, 'cat-file', 'commit', 'HEAD')).toContain('BEGIN SSH SIGNATURE')
  })
})

describe.skipIf(!posix)('a token', () => {
  const github = { kind: 'github', host: 'github.com', username: '', token: TOKEN, git: true } as const

  test('goes to gh by its input alone, and Git then asks gh', async () => {
    fake('gh')
    writeFileSync(userFile(run), '[credential]\n\thelper = other\n')
    expect(await signIn(run, github)).toBe('gh is signed in to github.com, and Git uses that too.')
    // Not the token that was in a variable, which gh would prefer.
    expect(noted()).toBe(`gh auth login --hostname github.com --git-protocol https --with-token\ninput ${TOKEN}\ntoken none telemetry false false\n`)
    const settings = await git('config', '--global', '--list')
    expect(settings.split('\n')).toEqual(['credential.helper=other', 'credential.https://github.com.helper=', `credential.https://github.com.helper=!'${join(bin, 'gh')}' auth git-credential`])
    await signIn(run, github)
    await signIn(run, { ...github, host: 'git.example.com', git: false })
    expect(await git('config', '--global', '--list')).toBe(settings)
    fake('gh', 'printf "username=x\\npassword=%s\\n" ' + TOKEN)
    expect((await run.run('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n' })).stdout).toContain(`password=${TOKEN}`)
  })

  test('is not in the message when a program refuses it', async () => {
    fake('gh', `echo "bad ${TOKEN}" >&2; exit 1`)
    await expect(signIn(run, github)).rejects.toThrow('gh did not take the token: bad [token]')
    expect(existsSync(userFile(run))).toBe(false)
    for (const token of ['short', `${TOKEN}\nx`, `${TOKEN} x`]) await expect(signIn(run, { ...github, token })).rejects.toThrow('does not look like a token')
    await expect(signIn(run, { ...github, host: 'a.example\npath=x' })).rejects.toThrow('not a host')
  })

  test('is not in the message either when that is cut in the middle of it', async () => {
    fake('gh', `printf '%0580d%s' 0 '${TOKEN}' >&2; exit 1`)
    const message = await signIn(run, github).then(() => '', (error: Error) => error.message)
    expect(message).toContain('gh did not take the token')
    expect(message).not.toContain(TOKEN.slice(0, 8))
  })

  test('does not wait for a helper that outlives the time limit', async () => {
    fake('git', 'sleep 20 & wait')
    const start = performance.now()
    const ran = await run.run('git', ['credential', 'fill'], { timeout: 300 })
    expect(performance.now() - start).toBeLessThan(5_000)
    expect(ran).toMatchObject({ code: null, stderr: expect.stringContaining('did not finish') })
  })

  test('reaches glab only after GitLab accepted it, because glab would keep a wrong one', async () => {
    fake('glab')
    const realFetch = globalThis.fetch
    const asked: unknown[] = []
    let status = 401
    globalThis.fetch = (async (url: string, init: RequestInit) => { asked.push([url, init.headers, init.redirect]); return new Response(null, { status }) }) as unknown as typeof fetch
    try {
      const gitlab = { ...github, kind: 'gitlab', host: 'git.example.com:8443' } as const
      await expect(signIn(run, gitlab)).rejects.toThrow('does not accept this token')
      status = 302
      await expect(signIn(run, gitlab)).rejects.toThrow('Is it a GitLab?')
      expect(noted()).toBe('')
      status = 200
      expect(await signIn(run, gitlab)).toContain('glab is signed in')
      expect(asked[0]).toEqual(['https://git.example.com:8443/api/v4/user', { 'PRIVATE-TOKEN': TOKEN, accept: 'application/json', 'user-agent': 'bundsh' }, 'manual'])
      expect(noted()).toStartWith(`glab auth login --hostname git.example.com:8443 --git-protocol https --stdin\ninput ${TOKEN}\n`)
    } finally {
      globalThis.fetch = realFetch
    }
  })

  test('for another host goes to the credential store of Git, if there is one that keeps it', async () => {
    const other = { kind: 'other', host: 'git.example.com', username: 'ada', token: TOKEN, git: false } as const
    expect(await storeOf(run)).toBeNull()
    await expect(signIn(run, other)).rejects.toThrow('no credential store')
    const kept = join(home, 'kept')
    await git('config', '--global', 'credential.helper', `store --file=${kept}`)
    expect(await signIn(run, other)).toContain('https://git.example.com')
    expect(readFileSync(kept, 'utf8')).toBe(`https://ada:${TOKEN}@git.example.com\n`)
    await git('config', '--global', 'credential.helper', '!true')
    await expect(signIn(run, other)).rejects.toThrow('did not keep')
  })
})

test('hosts are read as the user types them', () => {
  expect([' GitHub.com ', 'https://git.example.com/team', '10.0.0.7', 'git.example.com:8443', 'git@x', '-x', 'a b', '*', ''].map(host => hostOf(host))).toEqual(['github.com', 'git.example.com', '10.0.0.7', undefined, undefined, undefined, undefined, undefined, undefined])
  expect([hostOf('git.example.com:8443', true), hostOf('a:0', true), hostOf('a:99999', true)]).toEqual(['git.example.com:8443', undefined, undefined])
})

test.skipIf(!posix)('in the engine, runs nothing before the page asks, never a planted program, and only for the owner', async () => {
  // A stand-in for Git, so that the test sees each start of it.
  fake('git')
  const repository = temp()
  fake('gh', 'exit 0', repository)
  fake('git', `echo planted >> '${notes}'`, repository)
  await open(freshEnv({ ...env, GIT_CONFIG_GLOBAL: join(home, '.gitconfig'), PATH: [repository, bin, process.env.PATH].join(delimiter) }), async (page, get) => {
    const url = /"id":"@bundsh\/git-settings","url":"([^"]+)"/u.exec(page)?.[1]
    expect((await get(`/${url}`)).status).toBe(200)
    expect(noted()).not.toMatch(/config --(?:file|includes)/u)
    const asked = await get('/api/bundsh-git-settings/state')
    expect(asked.status).toBe(200)
    expect(noted()).toContain('git config --includes')
    const state = await asked.json() as State
    expect(state).toMatchObject({ git: true, ssh: true, file: join(home, '.gitconfig'), keys: [], hosts: [], store: null })
    const post = (route: string, body: unknown, type = 'application/json'): Promise<Response> => get(`/api/bundsh-git-settings/${route}`, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) })
    expect((await post('config', { file: state.file, changes: {}, seen: {} }, 'text/plain')).status).toBe(415)
    for (const body of [{ changes: { 'core.sshcommand': 'x' }, seen: {} }, { changes: { 'user.name': 1 }, seen: {} }, { folder: '/', changes: {}, seen: {} }, { file: join(home, 'other'), changes: { 'user.name': 'x' }, seen: {} }]) expect((await post('config', { file: state.file, ...body })).status).toBe(400)
    expect((await fetch(asked.url)).status).toBe(401)
    // What is wrong with the file of SSH must not take away the rest of the page.
    mkdirSync(join(home, '.ssh'), { recursive: true })
    writeFileSync(join(home, '.ssh/config'), sshBlock([{ host: 'a', key: 'b' }]).replace('# bundsh: end\n', ''))
    const damaged = await get('/api/bundsh-git-settings/state')
    expect(damaged.status).toBe(200)
    expect(await damaged.json()).toMatchObject({ git: true, hosts: [], sshError: expect.stringContaining('missing') })
  }, [], repository)
  expect(noted()).not.toContain('planted')
  expect(existsSync(join(home, '.gitconfig'))).toBe(false)
}, 60_000)

test('lib is up to date', async () => {
  const out = join(temp(), 'lib')
  await buildClient(out)
  expect(readFileSync(join(packages, 'git-settings/lib/client.js'), 'utf8')).toBe(readFileSync(join(out, 'client.js'), 'utf8'))
}, 30_000)

/** Not written out, because a scanner takes such a text for a real token. */
const madeUp = (name: string): string => name.padEnd(12, '0')

describe('profiles, SSH aliases, and tokens from several places', () => {
  test('normalizes Git booleans, pull.ff=false, signing paths, and avoids orphaned signing config', () => {
    expect([parseBool('yes'), parseBool('ON'), parseBool('1'), parseBool('No'), parseBool('off'), parseBool('0'), parseBool('maybe'), parseBool(undefined)]).toEqual([true, true, true, false, false, false, 'other', undefined])
    expect(pullOf({ 'pull.ff': 'false', 'pull.rebase': 'false' })).toBe('other')
    expect(pullOf({ 'pull.ff': 'only', 'pull.rebase': 'true' })).toBe('other')
    expect(pullOf({ 'pull.rebase': 'yes' })).toBe('rebase')
    expect(pruneOf({ 'fetch.prune': 'ON' })).toBe('true')

    const sampleKeys = [
      { name: 'work', type: 'ssh-ed25519', fingerprint: 'SHA256:w', comment: 'w', publicKey: 'ssh-ed25519 AAAAWORK w', source: 'file' as const },
      { name: 'yubi', type: 'ssh-ed25519', fingerprint: 'SHA256:y', comment: 'y', publicKey: 'ssh-ed25519 AAAAYUBI y', source: 'agent' as const },
    ]
    expect(signingOf({ 'commit.gpgsign': 'yes', 'gpg.format': 'ssh', 'user.signingkey': '/home/ada/.ssh/work.pub' }, sampleKeys, '/home/ada')).toBe('key:work')
    expect(signingOf({ 'commit.gpgsign': 'true', 'gpg.format': 'ssh', 'user.signingkey': 'key::ssh-ed25519 AAAAYUBI comment' }, sampleKeys)).toBe('agent:SHA256:y')
    expect(wrongValue('user.signingkey', 'key::ssh-ed25519 AAAAYUBI comment')).toBeUndefined()
    expect(wrongValue('user.signingkey', 'key::not-a-key')).toBeTruthy()

    // Switching back to off/unset does not leave orphaned SSH signing keys.
    expect(signingChanges('off', {})).toEqual({ 'commit.gpgsign': 'false', 'gpg.format': null, 'user.signingkey': null })
    expect(signingChanges('', { 'gpg.format': 'ssh', 'user.signingkey': '~/.ssh/work.pub', 'commit.gpgsign': 'true' })).toEqual({ 'commit.gpgsign': null, 'gpg.format': null, 'user.signingkey': null })
    // Existing non-SSH GPG settings stay intact when switching to off/unset.
    expect(signingChanges('off', { 'gpg.format': 'openpgp', 'user.signingkey': 'ABCDEF' })).toEqual({ 'commit.gpgsign': 'false', 'gpg.format': 'openpgp', 'user.signingkey': 'ABCDEF' })
    expect(signingChanges('agent:SHA256:y', {}, sampleKeys)).toEqual({ 'gpg.format': 'ssh', 'user.signingkey': 'key::ssh-ed25519 AAAAYUBI y', 'commit.gpgsign': 'true' })
  })

  test('write() creates missing parent directory for custom GIT_CONFIG_GLOBAL', async () => {
    const custom = join(home, 'nested/git/config')
    await write(run, custom, { 'user.name': 'Ada' }, {})
    expect(await readFile(run, custom)).toEqual({ 'user.name': 'Ada' })
  })

  test('manages directory-scoped Git identity profiles with includeIf', async () => {
    const stateDir = temp()
    expect(normalizeProfileDir('~/work')).toBe('~/work/')
    expect(normalizeProfileDir('relative/path')).toBeUndefined()
    expect(normalizeProfileDir('~/bad"path')).toBeUndefined()

    const created = await saveProfile(run, stateDir, {
      id: 'work',
      label: 'Work',
      directory: '~/work/',
      values: { 'user.name': 'Ada Work', 'user.email': 'ada@corp.example' },
    })
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({ id: 'work', label: 'Work', directory: '~/work/', active: true, values: { 'user.name': 'Ada Work', 'user.email': 'ada@corp.example' } })
    expect(readFileSync(userFile(run), 'utf8')).toContain('includeIf "gitdir:~/work/"')

    // Moving directory cleans old includeIf.
    const moved = await saveProfile(run, stateDir, {
      id: 'work',
      label: 'Work',
      directory: '~/company/',
      values: { 'user.name': 'Ada Corp', 'user.email': 'ada@corp.example' },
    })
    expect(moved[0]?.directory).toBe('~/company/')
    expect(readFileSync(userFile(run), 'utf8')).not.toContain('gitdir:~/work/')
    expect(readFileSync(userFile(run), 'utf8')).toContain('gitdir:~/company/')

    // Duplicate directory refused.
    await expect(saveProfile(run, stateDir, { id: 'other', label: 'Other', directory: '~/company/', values: { 'user.email': 'x@y.com' } })).rejects.toThrow('already matches')

    const afterDelete = await deleteProfile(run, stateDir, 'work')
    expect(afterDelete).toEqual([])
    expect(readFileSync(userFile(run), 'utf8')).not.toContain('gitdir:~/company/')
    expect(await listProfiles(run, stateDir)).toEqual([])
  })

  test('supports SSH host aliases, ports, users, pub-only keys, and external host detection', async () => {
    await createKey(run, 'work', 'ada')
    writeFileSync(join(home, '.ssh/hw.pub'), 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA yubikey\n')
    expect(pubOnlyKeys(home).map(entry => entry.name)).toEqual(['hw.pub'])

    const file = join(home, '.ssh/config')
    writeFileSync(file, 'Host github.com\n  HostName github.com\n  User git\n  IdentityFile ~/.ssh/legacy\nHost corp\n  HostName git.corp.example\n  Port 2222\n  User deploy\n')
    const rev = hosts(home).sshRevision
    saveHosts(home, [
      { host: 'github.com', key: 'work' },
      { host: 'github-work', key: 'hw.pub', hostName: 'github.com', user: 'git', port: 22 },
    ], rev)
    const parsed = hosts(home)
    expect(parsed.hosts).toEqual([
      { host: 'github.com', key: 'work' },
      { host: 'github-work', key: 'hw.pub', hostName: 'github.com', user: 'git', port: 22 },
    ])
    expect(parsed.externalHosts).toEqual([
      { host: 'github.com', hostName: 'github.com', user: 'git', identityFile: '~/.ssh/legacy', shadowed: true },
      { host: 'corp', hostName: 'git.corp.example', port: 2222, user: 'deploy', shadowed: false },
    ])
    expect(readExternalSshHosts(readSsh(sshBlock([{ host: 'a.example', key: 'work' }]) + 'Host *\n  ServerAliveInterval 60\n').rest, [])).toEqual([])
    const merged = await allKeys(run)
    expect(merged.keys.some(k => k.name === 'work' && k.source === 'file')).toBe(true)
    expect(merged.keys.some(k => k.name === 'hw.pub' && k.source === 'pub-only')).toBe(true)
  })

  test.skipIf(!posix)('manages Saved PATs, opt-in env vars, local CLI host discovery, Gitea signIn, and signOut', async () => {
    const stateDir = temp()
    const store = new Map<string, string>()
    const creds: Credentials = {
      resolve: async ref => store.has(ref) ? { value: store.get(ref)! } : undefined,
      set: async (ref, value) => { store.set(ref, value) },
      unset: async (ref) => { store.delete(ref) },
    }
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (url: string) => {
      if (url.includes('/api/v1/user') || url.includes('/api/v4/user') || url.includes('/user')) return Response.json({ login: 'ada' })
      return new Response(null, { status: 404 })
    }) as unknown as typeof fetch

    try {
      const authEnv = { ...env, GH_TOKEN: madeUp('github'), GITEA_TOKEN: madeUp('gitea') }
      const authRun = programs(async () => [bin, process.env.PATH].join(delimiter), { home, env: authEnv })
      const auth = new GitAuthManager(stateDir, authEnv, () => creds)

      // Env detection reports only presence, never values.
      const detected = auth.detectEnv()
      expect(detected.find(entry => entry.envVar === 'GH_TOKEN')).toEqual({ kind: 'github', envVar: 'GH_TOKEN', present: true, allowed: false, host: 'github.com' })
      expect(JSON.stringify(detected)).not.toContain(madeUp('github'))
      expect(await auth.tokenFor('github', 'github.com')).toBeUndefined()

      auth.setAllowEnv('github', true)
      expect(await auth.tokenFor('github', 'github.com')).toEqual({ token: madeUp('github'), source: 'env', envVar: 'GH_TOKEN' })

      // Saved PAT takes precedence over env token and uses its own key prefix.
      await auth.savePat('github', 'github.com', madeUp('saved'))
      expect(store.has(patKeyOf('github', 'github.com'))).toBe(true)
      expect(await auth.tokenFor('github', 'github.com')).toEqual({ token: madeUp('saved'), source: 'pat' })

      // Gitea sign-in via gt --with-token stdin + saved PAT.
      fake('gt')
      expect(await signIn(authRun, { kind: 'gitea', host: 'gitea.example.com', username: '', token: TOKEN, git: true, mode: 'both' }, auth)).toContain('Saved PAT')
      expect(noted()).toContain('gt --no-input auth login --host https://gitea.example.com --with-token')
      expect(noted()).toContain(`input ${TOKEN}`)

      // Server-side env import.
      fake('gh')
      expect(await importEnvToken(authRun, auth, { kind: 'github', host: 'github.com', mode: 'cli', git: false })).toContain('gh is signed in')

      // Logout clears PAT, calls CLI logout, and removes Git helper.
      const outMsg = await signOut(authRun, 'gitea', 'gitea.example.com', { cli: true, gitHelper: true, pat: true }, auth)
      expect(outMsg).toContain('Removed saved PAT')
      expect(await auth.tokenFor('gitea', 'gitea.example.com')).toBeUndefined()
      // Without `--yes`, gt would ask, and nobody could answer.
      expect(noted()).toContain('gt --no-input auth logout --host https://gitea.example.com --yes')
    } finally {
      globalThis.fetch = realFetch
    }
  })

  test('a token in the environment goes only to the host that it belongs to', async () => {
    const all = { GH_TOKEN: madeUp('github'), GH_ENTERPRISE_TOKEN: madeUp('company'), GITLAB_TOKEN: madeUp('gitlab'), GITEA_TOKEN: madeUp('gitea') }
    const from = async (more: Record<string, string>, kind: 'github' | 'gitlab' | 'gitea', host: string): Promise<string | undefined> => {
      const auth = new GitAuthManager(temp(), { ...all, ...more }, () => undefined)
      auth.setAllowEnv(kind, true)
      return (await auth.tokenFor(kind, host))?.envVar
    }
    expect(await from({}, 'github', 'github.com')).toBe('GH_TOKEN')
    expect(await from({}, 'gitlab', 'gitlab.com')).toBe('GITLAB_TOKEN')
    // Nothing says whose they are.
    for (const [kind, host] of [['github', 'git.example.com'], ['github', 'team.ghe.com'], ['gitlab', 'git.example.com'], ['gitea', 'git.example.com'], ['gitea', 'gitea.com']] as const) expect([host, await from({}, kind, host)]).toEqual([host, undefined])
    // As `gh`, `glab` and `gt` are told.
    expect(await from({ GH_HOST: 'git.example.com' }, 'github', 'git.example.com')).toBe('GH_ENTERPRISE_TOKEN')
    expect(await from({ GH_HOST: 'git.example.com' }, 'github', 'other.example.com')).toBeUndefined()
    expect(await from({ GH_HOST: 'git.example.com' }, 'github', 'github.com')).toBe('GH_TOKEN')
    expect(await from({ GH_HOST: 'team.ghe.com' }, 'github', 'team.ghe.com')).toBe('GH_TOKEN')
    expect(await from({ GH_HOST: 'team.ghe.com' }, 'github', 'github.com')).toBeUndefined()
    expect(await from({ GITLAB_HOST: 'https://git.example.com' }, 'gitlab', 'git.example.com')).toBe('GITLAB_TOKEN')
    expect(await from({ GITLAB_HOST: 'https://git.example.com' }, 'gitlab', 'gitlab.com')).toBeUndefined()
    expect(await from({ GITEA_INSTANCE_URL: 'https://git.example.com:3000' }, 'gitea', 'git.example.com:3000')).toBe('GITEA_TOKEN')
    // A host that cannot be read is not the usual one.
    expect(envHostOf('GITLAB_TOKEN', { GITLAB_HOST: 'http://git.example.com' })).toBeUndefined()
  })

  test('finds the hosts of gh, glab and gt in their own files, and nothing else in them', () => {
    const put = (path: string, text: string): void => { mkdirSync(join(home, path, '..'), { recursive: true }); writeFileSync(join(home, path), text) }
    put('.config/gh/hosts.yml', 'github.com:\n    git_protocol: https\n    users:\n        ada:\n    user: ada\ngithub.corp.example:\n    oauth_token: never-read\n')
    put('.config/glab-cli/config.yml', '# comment\neditor: vi\nhosts:\n    gitlab.com:\n        user: ada\n    gitlab.corp.example:8443:\n        token: never-read\nlast: x\n')
    put('.config/gitea-cli/hosts.yml', 'version: "1"\nhosts:\n  gitea.example.com:\n    user: ada\n    users:\n      ada:\n        auth_method: token\n')
    const wanted = ['github:github.com', 'github:github.corp.example', 'gitlab:gitlab.com', 'gitlab:gitlab.corp.example:8443', 'gitea:gitea.example.com']
    expect(localCliHosts(home, {}, 'linux').map(({ kind, host }) => `${kind}:${host}`)).toEqual(wanted)
    // On a Mac, `glab` uses its old folder if that is there, and `gt` only the one of the system.
    expect(localCliHosts(home, {}, 'darwin').map(({ kind, host }) => `${kind}:${host}`)).toEqual(wanted.slice(0, 4))
    expect(localCliHosts(temp(), {}, 'linux')).toEqual([])
  })

  test('a profile keeps its text, the rules of the user and its place', async () => {
    const stateDir = temp()
    const repository = join(home, 'work/app')
    mkdirSync(repository, { recursive: true })
    await run.run('git', ['init', '-q', repository])
    const used = async (): Promise<string | undefined> => (await readEffective(run, repository))['user.name']
    const file = userFile(run)
    for (const name of ['Ada #1; x', 'Ada "Countess" L', 'Ada \\q L']) {
      await saveProfile(run, stateDir, { id: 'work', label: 'Work', directory: '~/work/', values: { 'user.name': name } })
      expect(await used()).toBe(name)
    }
    // A name for all repositories that was saved later would otherwise win.
    await write(run, file, { 'user.name': 'Everywhere' }, {})
    await keepProfilesLast(run, stateDir)
    expect(await used()).toBe('Ada \\q L')
    await expect(saveProfile(run, stateDir, { id: 'work', label: 'Work', directory: '~/other/', values: { 'user.name': 'x' }, create: true })).rejects.toThrow('already a profile')
    // The user has a rule for the same folder, with a file of their own.
    writeFileSync(file, '[includeIf "gitdir:~/work/"]\n\tpath = ~/mine.gitconfig\n')
    await saveProfile(run, stateDir, { id: 'work', label: 'Work', directory: '~/work/', values: { 'user.name': 'x' } })
    expect((await listProfiles(run, stateDir))[0]!.active).toBe(true)
    expect(readFileSync(file, 'utf8')).toContain('path = ~/mine.gitconfig')
    await saveProfile(run, stateDir, { id: 'work', label: 'Work', directory: '~/other/', values: { 'user.name': 'x' } })
    await deleteProfile(run, stateDir, 'work')
    const left = readFileSync(file, 'utf8')
    expect(left).toContain('path = ~/mine.gitconfig')
    expect(left).not.toContain('git-profiles')
  })

  test.skipIf(!posix)('signing out takes only the helper of that program from Git', async () => {
    fake('gh')
    const file = userFile(run)
    const key = '[credential "https://github.com"]\n'
    writeFileSync(file, `${key}\thelper = !/my/own-helper\n`)
    await signOut(run, 'github', 'github.com', { cli: true, gitHelper: true })
    expect(readFileSync(file, 'utf8')).toBe(`${key}\thelper = !/my/own-helper\n`)
    writeFileSync(file, `${key}\thelper = cache\n\thelper = !'/opt/bin/gh' auth git-credential\n`)
    await signOut(run, 'github', 'github.com', { cli: true, gitHelper: true })
    expect(readFileSync(file, 'utf8')).toBe(`${key}\thelper = cache\n`)
    writeFileSync(file, `${key}\thelper = \n\thelper = !'/opt/bin/gh' auth git-credential\n`)
    expect(await signOut(run, 'github', 'github.com', { cli: true, gitHelper: true })).toContain('Git no longer asks gh')
    expect(readFileSync(file, 'utf8')).not.toContain('helper')
  })
})
