/** SSH keys and which host gets which. Reads only public halves, never a private key. */
import { createHash, randomUUID } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { RefusedError } from './git-config.ts'
import { said, type Programs } from './run.ts'
import { hostOf, isKeyName, readSsh, sshBlock, type HostKey, type SshKey } from './shared.ts'

const folder = (home: string): string => join(home, '.ssh')
const configFile = (home: string): string => join(folder(home), 'config')

export function keys(home: string): SshKey[] {
  if (!existsSync(folder(home))) return []
  return readdirSync(folder(home)).filter(file => file.endsWith('.pub')).sort().flatMap((file) => {
    const name = file.slice(0, -4)
    const path = join(folder(home), file)
    // A public half alone, such as one of a hardware key's agent, cannot be chosen by its file.
    if (!isKeyName(name) || !existsSync(join(folder(home), name)) || !statSync(path).isFile() || statSync(path).size > 20_000) return []
    const publicKey = readFileSync(path, 'utf8').trim()
    const [, type, blob, comment = ''] = /^((?:ssh|ecdsa|sk)-[\w@.-]+) ([A-Za-z0-9+/=]+)(?: ([^\n]*))?$/u.exec(publicKey) ?? []
    if (type === undefined || blob === undefined) return []
    return [{ name, type, comment, publicKey, fingerprint: `SHA256:${createHash('sha256').update(Buffer.from(blob, 'base64')).digest('base64').replace(/=+$/u, '')}` }]
  })
}

const text = (home: string): string => existsSync(configFile(home)) ? readFileSync(configFile(home), 'utf8') : ''
const revisionOf = (content: string): string => createHash('sha256').update(content).digest('hex')

export function hosts(home: string): { hosts: HostKey[]; sshFile: string; sshRevision: string } {
  const content = text(home)
  return { hosts: readSsh(content).hosts, sshFile: configFile(home), sshRevision: revisionOf(content) }
}

/** Replace our part of `~/.ssh/config`, and keep every other byte. */
export function saveHosts(home: string, wanted: readonly HostKey[], revision: string): void {
  const known = new Set(keys(home).map(({ name }) => name))
  for (const { host, key } of wanted) {
    if (hostOf(host) !== host) throw new RefusedError(`"${host}" is not a host name.`)
    if (!known.has(key)) throw new RefusedError(`There is no key "${key}" in ${folder(home)}.`)
  }
  if (new Set(wanted.map(({ host }) => host)).size !== wanted.length) throw new RefusedError('A host is there twice.')
  const before = text(home)
  if (revisionOf(before) !== revision) throw new RefusedError(`${configFile(home)} was changed elsewhere, so nothing was saved. Try again.`)
  mkdirSync(folder(home), { recursive: true, mode: 0o700 })
  // It can be a link into a folder with the user's settings, which must stay one.
  const target = existsSync(configFile(home)) ? realpathSync(configFile(home)) : configFile(home)
  const mode = existsSync(target) ? statSync(target).mode & 0o777 : 0o600
  const partial = join(dirname(target), `.bundsh-${randomUUID()}`)
  try {
    writeFileSync(partial, sshBlock(wanted) + readSsh(before).rest, { mode, flag: 'wx' })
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

/** Sign in once, as Git would, and say what the host answered. */
export async function test(programs: Programs, host: string): Promise<{ ok: boolean; message: string }> {
  if (hostOf(host) !== host) throw new RefusedError(`"${host}" is not a host name.`)
  const ran = await programs.run('ssh', [
    '-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'StrictHostKeyChecking=yes', '-o', 'ClearAllForwardings=yes', '-o', 'ForwardAgent=no', `git@${host}`,
  ], { timeout: 20_000 })
  const message = said(ran)
  if (/Host key verification failed|No .*host key is known/iu.test(ran.stderr))
    return { ok: false, message: `This computer does not know ${host} yet. Run "ssh -T git@${host}" in a terminal once, and compare the fingerprint with the one that the host publishes.` }
  // 255 is SSH's own. Others come from the host, which allows no shell and so ends with an error after a good sign-in.
  return ran.code !== null && ran.code !== 255 ? { ok: true, message } : { ok: false, message: message || `${host} did not answer.` }
}
