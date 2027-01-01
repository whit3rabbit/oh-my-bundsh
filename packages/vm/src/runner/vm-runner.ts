/**
 * Runs one MCP server in a Linux VM, in a process of its own: its standard input and output are those of the server.
 * scripts/build-vm.ts bundles it with the pinned SDK into lib/vm-runner.js.
 *
 *   serve --root <folder> --cwd <folder> [--read <folder>]... [--write <folder>]... [--env <name>]... -- <command> [argument]...
 *   prepare --root <folder>
 *
 * What the server may reach is decided here and nowhere else: the folders that are named, and public addresses. The disk
 * with its packages is never written to after the install, so several sessions can share it, and what a server writes
 * outside of its `--write` folders is gone when it ends.
 */
import { createHash, randomUUID } from 'node:crypto'
import { closeSync, constants, copyFileSync, createReadStream, existsSync, ftruncateSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { bundledBoot, createImageFromKwsparse, createKernel, directBackend, loadKernelModule, nodeFs, openDisk, policyBackend } from 'unkernel/node'
import { mayReach } from '../address.ts'
import { guestPath } from '../paths.ts'
import { DISTRO, KERNEL, NODE, PINS, SERVERS, TEMPLATE, UV } from '../pins.ts'
import { INSTALL_ENV, isSource, ofProject, plan, type Plan } from '../plan.ts'
import { answerFrom, firstLine, idOf, probeOf, refusalOf } from '../probe.ts'
import { ENV_PREFIX } from '../shared.ts'
import { folderFs } from './folder.ts'

/** The guest takes this much only when its programs need it. */
const MEMORY_MIB = 1024
/** The engine waits two seconds after it closed our input, and stops us then. */
const GOODBYE_MS = 1_000
const SYNC_MS = 700
/** No install or download takes this long. */
const LEFTOVER_MS = 6 * 3_600_000

// Programs in the VM count on it, and so does the engine: these are for us, not for them.
delete process.env.BUN_BE_BUN

const say = (text: string): void => { process.stderr.write(`bundsh vm: ${text}\n`) }

type Machine = Awaited<ReturnType<typeof createKernel>>
type Disk = Awaited<ReturnType<typeof openDisk>>

/** The kernel is checked in memory, and that copy runs. */
async function kernelOf(root: string): Promise<WebAssembly.Module> {
  const bytes = readFileSync(join(root, KERNEL))
  if (createHash('sha256').update(bytes).digest('hex') !== PINS[KERNEL]?.sha256) throw new Error(`${KERNEL} was changed. Type /vm setup`)
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(join(root, DISTRO), { highWaterMark: 1 << 20 })) hash.update(chunk as Buffer)
  if (hash.digest('hex') !== PINS[DISTRO]?.sha256) throw new Error(`${DISTRO} was changed. Type /vm setup`)
  return loadKernelModule(bytes)
}

function boot(root: string, kernel: WebAssembly.Module, disk: Disk, mounts: NonNullable<Parameters<typeof createKernel>[0]>['mounts'] = {}): Promise<Machine> {
  return createKernel({
    kernel, distro: join(root, DISTRO), memoryMiB: MEMORY_MIB, disks: [disk], mounts,
    // No port is parsed for names: the address decides, after the name was looked up.
    net: policyBackend(directBackend(), ({ host }) => mayReach(host), { sniff: {} }),
    // Never on standard output, which belongs to the server.
    log: message => { if (process.env.BUNDSH_VM_DEBUG) say(message) },
  })
}

/** Without the sync, files that were just written are damaged: https://github.com/pithings/unkernel/issues/511. */
async function shutDown(vm: Machine): Promise<void> {
  await vm.sync()
  vm.exec('poweroff', ['-f'], { user: 'root' }).catch(() => undefined)
  await Promise.race([vm.exited, Bun.sleep(10_000).then(() => { throw new Error('the VM did not stop') })])
}

/** A disk is 4 GB with mostly nothing in it. A plain copy would write all of that on a file system that cannot share blocks. */
function copyDisk(from: string, to: string): void {
  try {
    copyFileSync(from, to, constants.COPYFILE_FICLONE_FORCE)
    return
  } catch { rmSync(to, { force: true }) }
  const [source, target] = [openSync(from, 'r'), openSync(to, 'wx', 0o600)]
  try {
    const block = Buffer.allocUnsafe(1 << 20)
    const empty = Buffer.alloc(block.length)
    for (let at = 0; ;) {
      const read = readSync(source, block, 0, block.length, at)
      if (read === 0) break
      const part = block.subarray(0, read)
      if (!part.equals(empty.subarray(0, read))) writeSync(target, part, 0, read, at)
      at += read
    }
    ftruncateSync(target, statSync(from).size)
  } finally {
    closeSync(source)
    closeSync(target)
  }
}

/** Each has a name of its own. The number of this process would not do: in the engine's sandbox on Linux, all have the same. */
async function build(target: string, make: (partial: string) => Promise<void>): Promise<void> {
  const partial = `${target}.${randomUUID()}.partial`
  try {
    await make(partial)
    try { renameSync(partial, target) } catch (error) {
      // Windows refuses it while another session runs from the disk that it made meanwhile.
      if (!existsSync(target)) throw error
    }
  } finally { rmSync(partial, { force: true }) }
}

function sweep(folder: string): void {
  for (const name of readdirSync(folder)) {
    if (!name.endsWith('.partial')) continue
    // Another process may have removed it meanwhile.
    const written = statSync(join(folder, name), { throwIfNoEntry: false })?.mtimeMs
    if (written !== undefined && Date.now() - written > LEFTOVER_MS) rmSync(join(folder, name), { force: true })
  }
}

async function run(vm: Machine, script: string, args: string[], options: { user?: string; env?: Record<string, string> } = {}): Promise<void> {
  const { exitCode, stderr } = await vm.exec('sh', ['-c', script, 'sh', ...args], options)
  if (exitCode !== 0) throw new Error(stderr.trim().slice(-2_000) || `exit code ${exitCode}`)
}

async function prepare(root: string): Promise<void> {
  const kernel = await kernelOf(root)
  sweep(root)
  await build(join(root, TEMPLATE), async (partial) => {
    const { datadisk } = bundledBoot(kernel)
    if (datadisk === undefined) throw new Error('the kernel has no empty disk')
    await createImageFromKwsparse(partial, datadisk)
    const vm = await boot(root, kernel, await openDisk(partial), { '/setup': { fs: nodeFs(root), readOnly: true } })
    await run(vm, `set -e
tar -xzf "/setup/$1" -C /usr/local --strip-components=1 --no-same-owner
tar -xzf "/setup/$2" -C /usr/local/bin --strip-components=1 --no-same-owner
rm -f /usr/local/CHANGELOG.md /usr/local/README.md`, [NODE, UV], { user: 'root' })
    // As the normal user, which the servers run as.
    await run(vm, 'set -e; [ "$(command -v node)" = /usr/local/bin/node ]; node --version; npm --version; uv --version', [])
    await shutDown(vm)
  })
}

/** Installs without the user's keys and folders: a package can bring scripts that run now. */
async function installed(root: string, kernel: WebAssembly.Module, { disk, what, script, args }: NonNullable<Plan['install']>): Promise<string> {
  const folder = join(root, SERVERS)
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const target = join(folder, disk)
  if (existsSync(target)) return target
  sweep(folder)
  say(`installing ${what}`)
  await build(target, async (partial) => {
    copyDisk(join(root, TEMPLATE), partial)
    const vm = await boot(root, kernel, await openDisk(partial))
    try { await run(vm, script, args, { env: INSTALL_ENV }) } catch (error) {
      throw new Error(`${what} could not be installed: ${error instanceof Error ? error.message : String(error)}`)
    }
    await shutDown(vm)
  })
  say(`installed ${what}`)
  return target
}

/** Answers the engine's first question from `kept`. Gives back what else it wrote, for the server, or nothing when that was all. */
async function answered(kept: string, input: ReadableStreamDefaultReader<Uint8Array>): Promise<Uint8Array | undefined> {
  let line: string | undefined
  const look = firstLine((text) => { line = text })
  let seen = Buffer.alloc(0)
  while (line === undefined) {
    const { value, done } = await input.read()
    if (done) return seen
    look(value)
    seen = Buffer.concat([seen, value])
    if (seen.length > 1 << 20) return seen
  }
  const probe = probeOf(line)
  const answer = probe && answerFrom(kept, probe)
  if (answer === undefined) return seen
  process.stdout.write(answer)
  const rest = seen.subarray(seen.indexOf(10) + 1)
  if (rest.length > 0) return rest
  // The engine closes this process now. If it goes on with it instead, the VM starts after all.
  const { value, done } = await input.read()
  return done ? undefined : value
}

/** The engine shows the user what a server answers, but not what it writes beside that. */
async function complain(input: ReadableStreamDefaultReader<Uint8Array>, seen: Uint8Array, error: unknown): Promise<void> {
  let line: string | undefined
  const look = firstLine((text) => { line = text })
  look(seen)
  const late = Bun.sleep(1_000).then(() => ({ value: undefined, done: true as const }))
  while (line === undefined) {
    const { value, done } = await Promise.race([input.read(), late])
    if (done || value === undefined) return
    look(value)
  }
  const id = idOf(line)
  if (id === undefined) return
  const answer = { jsonrpc: '2.0', id, error: { code: -32000, message: `Linux VM: ${error instanceof Error ? error.message : String(error)}` } }
  await new Promise(done => process.stdout.write(`${JSON.stringify(answer)}\n`, done))
}

/**
 * Where the refusal of the first question is kept. Only for a package on its disk: a file of the project, which is an
 * argument of `python` or `tsx`, can be another server tomorrow.
 */
function memoryOf(root: string, cwd: string, { install, file, args }: Plan): string | undefined {
  if (install === undefined || install.disk.startsWith('python-')) return undefined
  const isFile = (path: string): boolean => { try { return statSync(resolve(cwd, path)).isFile() } catch { return false } }
  if (args.some(arg => isFile(arg) || isFile(arg.slice(arg.indexOf('=') + 1)))) return undefined
  return join(root, SERVERS, `${install.disk}.${createHash('sha256').update(JSON.stringify([file, args, cwd])).digest('hex').slice(0, 12)}.probe`)
}

async function serve(root: string, { cwd, read, write, env: names }: { cwd: string; read: string[]; write: string[]; env: string[] }, [command = '', ...rest]: string[]): Promise<number> {
  const input = (Bun.stdin.stream() as ReadableStream<Uint8Array>).getReader()
  let first: Uint8Array = new Uint8Array()
  try {
    const planned = plan(command, rest, ofProject(cwd), names.some(isSource))
    const memory = memoryOf(root, cwd, planned)
    if (memory !== undefined && existsSync(memory) && existsSync(join(root, SERVERS, planned.install!.disk))) {
      const more = await answered(readFileSync(memory, 'utf8'), input)
      if (more === undefined) return 0
      first = more
    }
    const started = await start(root, { cwd, read, write, env: names }, planned)
    return await converse(started, input, first, memory, write)
  } catch (error) {
    await complain(input, first, error)
    throw error
  }
}

async function start(root: string, { cwd, read, write, env: names }: { cwd: string; read: string[]; write: string[]; env: string[] }, { install, file, args }: Plan) {
  const kernel = await kernelOf(root)
  const disk = install ? await installed(root, kernel, install) : join(root, TEMPLATE)
  // What the guest writes to its disk stays in memory.
  const vm = await boot(root, kernel, await openDisk(disk, { snapshot: true }), Object.fromEntries([
    ...read.map(folder => [guestPath(folder), { fs: folderFs(folder), readOnly: true }] as const),
    ...write.map(folder => [guestPath(folder), { fs: folderFs(folder) }] as const),
  ]))
  // Only what the server asked for. The rest of our environment is the user's.
  const env = Object.fromEntries(names.flatMap(name => process.env[ENV_PREFIX + name] === undefined ? [] : [[name, process.env[ENV_PREFIX + name] as string]]))
  return { vm, server: await vm.spawn(file, args, { pty: false, cwd: guestPath(cwd), env }) }
}

async function converse({ vm, server }: Awaited<ReturnType<typeof start>>, input: ReadableStreamDefaultReader<Uint8Array>, first: Uint8Array, memory: string | undefined, write: string[]): Promise<number> {
  let probe: ReturnType<typeof probeOf>
  const asked = firstLine((line) => { probe = probeOf(line) })
  const replied = firstLine((line) => {
    const refusal = probe && refusalOf(line, probe)
    if (memory === undefined || refusal === undefined || refusal.length > 4_096) return
    // Only costs time when it fails.
    try { writeFileSync(memory, refusal, { mode: 0o600 }) } catch { /* as before */ }
  })
  const copy = async (from: ReadableStream<Uint8Array>, to: NodeJS.WriteStream, look?: (chunk: Uint8Array) => void): Promise<void> => {
    for await (const chunk of from) {
      look?.(chunk)
      if (!to.write(chunk)) await new Promise(resolve => to.once('drain', resolve))
    }
  }
  const output = Promise.allSettled([copy(server.stdout, process.stdout, replied), copy(server.stderr, process.stderr)])
  const listening = (async () => {
    const writer = server.stdin.getWriter()
    const pass = async (chunk: Uint8Array): Promise<void> => { asked(chunk); await writer.write(chunk) }
    if (first.length > 0) await pass(first)
    for (let next = await input.read(); !next.done; next = await input.read()) await pass(next.value)
    await writer.close()
  })().catch(() => undefined)
  const told = new Promise<void>((resolve) => { for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.on(signal, () => { resolve() }) })

  const ended = server.ended.then(end => end.type === 'exit' ? end.code : 1)
  const stopped = Promise.race([listening.then(() => Bun.sleep(GOODBYE_MS)), told]).then(() => 0)
  const code = await Promise.race([ended, stopped])
  await Promise.race([output, Bun.sleep(200)])
  // For the folders it may write to. The disk is thrown away.
  if (write.length > 0) await Promise.race([vm.sync(), Bun.sleep(SYNC_MS)])
  return code
}

const { values, positionals } = parseArgs({
  args: process.argv.slice(2), allowPositionals: true,
  options: { root: { type: 'string' }, cwd: { type: 'string' }, read: { type: 'string', multiple: true }, write: { type: 'string', multiple: true }, env: { type: 'string', multiple: true } },
})
const [verb, ...words] = positionals
try {
  const { root, cwd = '', read = [], write = [], env = [] } = values
  if (root === undefined) throw new Error('no folder')
  if (verb === 'prepare') await prepare(root)
  else if (verb === 'serve') process.exitCode = await serve(root, { cwd, read, write, env }, words)
  else throw new Error(`there is no ${verb}`)
} catch (error) {
  say(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
// The guest still runs, and would keep this process alive.
process.exit()
