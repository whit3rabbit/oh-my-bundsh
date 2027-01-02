/** SSH keys and which host gets which. Reads only public halves, never a private key. */
import { createHash, randomUUID } from 'node:crypto'
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { RefusedError } from './git-config.ts'
import { said, type Programs } from './run.ts'
import { hostOf, isHostKeyRef, isKeyName, isSshAlias, isSshUser, isValidPort, readExternalSshHosts, readSsh, sshBlock, type ExternalSshHost, type HostKey, type SshKey, type State } from './shared.ts'

const folder = (home: string): string => join(home, '.ssh')
const configFile = (home: string): string => join(folder(home), 'config')

const PUB_LINE = /^((?:ssh|ecdsa|sk)-[\w@.-]+) ([A-Za-z0-9+/=]+)(?: ([^\n]*))?$/u

function parsePublicKey(name: string, publicKey: string): SshKey | undefined {
  const [, type, blob, comment = ''] = PUB_LINE.exec(publicKey.trim()) ?? []
  if (type === undefined || blob === undefined) return undefined
  return {
    name,
    type,
    comment,
    publicKey: publicKey.trim(),
    fingerprint: `SHA256:${createHash('sha256').update(Buffer.from(blob, 'base64')).digest('base64').replace(/=+$/u, '')}`,
  }
}

function scanKeys(home: string): { fileKeys: SshKey[]; pubOnly: SshKey[] } {
  const dir = folder(home)
  if (!existsSync(dir)) return { fileKeys: [], pubOnly: [] }
  const fileKeys: SshKey[] = []
  const pubOnly: SshKey[] = []
  for (const file of readdirSync(dir).filter(entry => entry.endsWith('.pub')).sort()) {
    const name = file.slice(0, -4)
    if (!isKeyName(name)) continue
    const path = join(dir, file)
    let publicKey: string
    try {
      const info = statSync(path)
      if (!info.isFile() || info.size > 20_000) continue
      publicKey = readFileSync(path, 'utf8').trim()
    } catch {
      continue
    }
    if (existsSync(join(dir, name))) {
      const parsed = parsePublicKey(name, publicKey)
      if (parsed) fileKeys.push(parsed)
    } else {
      const parsed = parsePublicKey(file, publicKey)
      if (parsed) pubOnly.push({ ...parsed, source: 'pub-only' as const })
    }
  }
  return { fileKeys, pubOnly }
}

/** Standard keypairs in `~/.ssh` (exact historical shape for backwards compatibility). */
export function keys(home: string): SshKey[] {
  return scanKeys(home).fileKeys
}

/** Public-only key files in `~/.ssh` (e.g. hardware tokens, 1Password, Secretive). */
export function pubOnlyKeys(home: string): SshKey[] {
  return scanKeys(home).pubOnly
}

/** Public keys currently loaded in `ssh-agent` via `ssh-add -L`. Never reads a private key. */
export async function agentKeys(programs: Programs): Promise<{ active: boolean; keys: SshKey[] }> {
  if (!programs.env.SSH_AUTH_SOCK || await programs.find('ssh-add') === undefined) return { active: false, keys: [] }
  const ran = await programs.run('ssh-add', ['-L'], { timeout: 3_000 }).catch(() => undefined)
  if (!ran) return { active: false, keys: [] }
  // Exit code 1 means agent is running but has no identities.
  if (ran.code === 1) return { active: true, keys: [] }
  if (ran.code !== 0) return { active: false, keys: [] }
  const list = ran.stdout.split(/\r?\n/u).flatMap((line, index) => {
    const trimmed = line.trim()
    if (!trimmed) return []
    const parsed = parsePublicKey(trimmed.split(/\s+/u).slice(2).join(' ') || `agent-key-${index + 1}`, trimmed)
    return parsed ? [{ ...parsed, source: 'agent' as const, inAgent: true }] : []
  })
  return { active: true, keys: list }
}

/** All SSH keys: `~/.ssh` keypairs, `.pub`-only keys, and `ssh-agent`-only keys. */
export async function allKeys(programs: Programs): Promise<{ keys: SshKey[]; sshAgent: boolean }> {
  const scanned = scanKeys(programs.home)
  const fileKeys = scanned.fileKeys.map((key): SshKey => ({ ...key, source: 'file' }))
  const pubOnly = scanned.pubOnly
  const agent = await agentKeys(programs)
  const agentFps = new Set(agent.keys.map(({ fingerprint }) => fingerprint))
  const seenFps = new Set<string>()
  const merged: SshKey[] = []
  for (const key of [...fileKeys, ...pubOnly]) {
    seenFps.add(key.fingerprint)
    merged.push(agentFps.has(key.fingerprint) ? { ...key, inAgent: true } : key)
  }
  for (const key of agent.keys) {
    if (!seenFps.has(key.fingerprint)) {
      seenFps.add(key.fingerprint)
      merged.push(key)
    }
  }
  return { keys: merged, sshAgent: agent.active }
}

/** One character for each byte, so that text in another encoding is written back as it was. What we add is ASCII. */
const text = (home: string): string => existsSync(configFile(home)) ? readFileSync(configFile(home), 'latin1') : ''
const revisionOf = (content: string): string => createHash('sha256').update(content).digest('hex')

/** Never throws: a damaged file must not take the rest of the page away. */
export function hosts(home: string): Pick<State, 'hosts' | 'sshFile' | 'sshRevision' | 'sshError' | 'externalHosts'> {
  const sshFile = configFile(home)
  try {
    const content = text(home)
    const parsed = readSsh(content)
    return {
      hosts: parsed.hosts,
      externalHosts: readExternalSshHosts(parsed.rest, parsed.hosts),
      sshFile,
      sshRevision: revisionOf(content),
      sshError: null,
    }
  } catch (error) {
    return { hosts: [], externalHosts: [], sshFile, sshRevision: '', sshError: error instanceof Error ? error.message : String(error) }
  }
}

/** Replace our part of `~/.ssh/config`, and keep every other byte. */
export function saveHosts(home: string, wanted: readonly HostKey[], revision: string): void {
  const dir = folder(home)
  for (const { host, key, hostName, port, user } of wanted) {
    if (hostName === undefined || hostName === '') {
      if (hostOf(host) !== host) throw new RefusedError(`"${host}" is not a host name.`)
    } else {
      if (!isSshAlias(host)) throw new RefusedError(`"${host}" is not a valid SSH host alias.`)
      if (hostOf(hostName) !== hostName) throw new RefusedError(`"${hostName}" is not a host name.`)
    }
    if (user !== undefined && user !== '' && !isSshUser(user)) throw new RefusedError(`"${user}" is not a valid SSH user name.`)
    if (!isValidPort(port)) throw new RefusedError(`"${String(port)}" is not a valid SSH port (1-65535).`)
    const pubPath = join(dir, key.endsWith('.pub') ? key : `${key}.pub`)
    if (!isHostKeyRef(key) || !existsSync(pubPath)) throw new RefusedError(`There is no key "${key}" in ${dir}.`)
  }
  if (new Set(wanted.map(({ host }) => host.toLowerCase())).size !== wanted.length) throw new RefusedError('A host is there twice.')
  if (!existsSync(configFile(home)) && lstatSync(configFile(home), { throwIfNoEntry: false })) throw new RefusedError(`${configFile(home)} is a link that leads nowhere, so nothing was saved.`)
  const before = text(home)
  if (revisionOf(before) !== revision) throw new RefusedError(`${configFile(home)} was changed elsewhere, so nothing was saved. Try again.`)
  mkdirSync(folder(home), { recursive: true, mode: 0o700 })
  // It can be a link into a folder with the user's settings, which must stay one.
  const target = existsSync(configFile(home)) ? realpathSync(configFile(home)) : configFile(home)
  const mode = existsSync(target) ? statSync(target).mode & 0o777 : 0o600
  const partial = join(dirname(target), `.bundsh-${randomUUID()}`)
  try {
    writeFileSync(partial, sshBlock(wanted) + readSsh(before).rest, { mode, flag: 'wx', encoding: 'latin1' })
    chmodSync(partial, mode)
    renameSync(partial, target)
  } finally {
    rmSync(partial, { force: true })
  }
}

/** Make a key without a passphrase. One would be visible to other programs in the arguments of `ssh-keygen`. */
export async function createKey(programs: Programs, name: string, comment: string): Promise<void> {
  if (!isKeyName(name)) throw new RefusedError('Use letters, digits, ".", "_" and "-" for the name of the key.')
  if (!/^[^\p{Cc}-][^\p{Cc}]{0,99}$/u.test(comment)) throw new RefusedError('The comment must be one short line, and not start with "-".')
  const path = join(folder(programs.home), name)
  if (existsSync(path) || existsSync(`${path}.pub`)) throw new RefusedError(`There is a key "${name}" already.`)
  mkdirSync(folder(programs.home), { recursive: true, mode: 0o700 })
  // Without an answer, it does not replace a key that appears in between.
  const ran = await programs.run('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', comment, '-f', path])
  if (ran.code !== 0) throw new RefusedError(`ssh-keygen made no key: ${said(ran)}`)
}

/** Sign in once, as Git would, and say what the host answered. Supports both hostnames and configured SSH aliases. */
export async function test(programs: Programs, host: string, options?: { user?: string; port?: number }): Promise<{ ok: boolean; message: string }> {
  const configured = hosts(programs.home)
  const managed = configured.hosts.find(entry => entry.host === host)
  const external = (configured.externalHosts ?? []).find(entry => entry.host === host)
  const isAlias = managed !== undefined || external !== undefined
  if (!isAlias && hostOf(host) !== host) throw new RefusedError(`"${host}" is not a host name.`)
  if (isAlias && !isSshAlias(host)) throw new RefusedError(`"${host}" is not a valid SSH alias.`)
  if (options?.user !== undefined && options.user !== '' && !isSshUser(options.user)) throw new RefusedError(`"${options.user}" is not a valid SSH user name.`)
  if (!isValidPort(options?.port)) throw new RefusedError(`"${String(options?.port)}" is not a valid SSH port.`)
  const hasConfiguredUser = (managed?.user !== undefined && managed.user !== '') || (external?.user !== undefined && external.user !== '')
  const target = options?.user ? `${options.user}@${host}` : hasConfiguredUser ? host : `git@${host}`
  const portArgs = options?.port !== undefined ? ['-p', String(options.port)] : []
  const ran = await programs.run('ssh', [
    // Over a connection that is open already, SSH would not try the key.
    '-T', '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'StrictHostKeyChecking=yes', '-o', 'ClearAllForwardings=yes', '-o', 'ForwardAgent=no',
    ...portArgs,
    target,
  ], { timeout: 20_000 })
  const message = said(ran)
  if (/Host key verification failed|No .*host key is known/iu.test(ran.stderr))
    return { ok: false, message: `This computer does not know ${host} yet. Run "ssh -T ${target}" in a terminal once, and compare the fingerprint with the one that the host publishes.` }
  // 255 is SSH's own. Others come from the host, which allows no shell and so ends with an error after a good sign-in.
  return ran.code !== null && ran.code !== 255 ? { ok: true, message } : { ok: false, message: message || `${host} did not answer.` }
}
