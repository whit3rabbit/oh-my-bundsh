/** The files of the VM: which are there, and how they get there. */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DISTRO, KERNEL, PINS, SERVERS, TEMPLATE, type Pin } from './pins.ts'
import { PREPARE, PREPARE_ENV } from './prepare.ts'

/** Other pins, or another preparation, make another VM, with disks of its own. */
const VERSION = createHash('sha256').update(JSON.stringify([Object.entries(PINS).map(([name, { sha256 }]) => [name, sha256]), PREPARE, PREPARE_ENV])).digest('hex').slice(0, 12)

/** The disk holds these once it is prepared. */
const onlyForSetup = (name: string): boolean => name !== KERNEL && name !== DISTRO

export const megabytes = (bytes: number): number => Math.round(bytes / 1e6)

export class Files {
  readonly root: string
  private readonly folder: string

  constructor(home: string, private readonly mirror = '', private readonly pins: Readonly<Record<string, Pin>> = PINS) {
    this.folder = join(home, 'vm')
    this.root = join(this.folder, VERSION)
  }

  /** Whether a server can start. The runner checks the contents each time. */
  ready(): boolean { return [KERNEL, DISTRO, TEMPLATE].every(name => existsSync(join(this.root, name))) }

  /** What setup still has to load. */
  missing(): { name: string; url: string; bytes: number }[] {
    const template = existsSync(join(this.root, TEMPLATE))
    return Object.entries(this.pins).filter(([name]) => !(template && onlyForSetup(name)) && !this.intact(name))
      .map(([name, { url, bytes }]) => ({ name, url: this.addressOf(name, url), bytes }))
  }

  /** What was installed for servers, and how much room it takes. */
  servers(): { name: string; megabytes: number }[] {
    const folder = join(this.root, SERVERS)
    if (!existsSync(folder)) return []
    // A disk is a sparse file: its size says 4 GB, and only its blocks say how much is used.
    return readdirSync(folder).filter(name => name.endsWith('.img')).sort().map((name) => {
      const { blocks, size } = statSync(join(folder, name))
      return { name: name.replace(/-[\da-f]{12}\.img$/u, ''), megabytes: megabytes(process.platform === 'win32' ? size : blocks * 512) }
    })
  }

  /** The next start of each server installs it again. One that runs keeps its disk until it ends. The folder stays: a sandbox around a server names it. */
  dropServers(): void {
    const folder = join(this.root, SERVERS)
    if (existsSync(folder)) for (const name of readdirSync(folder)) rmSync(join(folder, name), { force: true })
  }

  remove(): void { rmSync(this.folder, { recursive: true, force: true }) }

  /** Each file gets its name only after its hash matched, so a download that was interrupted continues with the next file. */
  async download(signal: AbortSignal): Promise<void> {
    mkdirSync(this.root, { recursive: true, mode: 0o700 })
    for (const { name, url } of this.missing()) {
      const { sha256, bytes } = this.pins[name] as Pin
      const partial = join(this.root, `${name}.${randomUUID()}.partial`)
      try {
        const response = await fetch(url, { signal })
        if (!response.ok || !response.body) throw new Error(`${name}: ${new URL(url).host} answered HTTP ${response.status}`)
        const hash = createHash('sha256')
        const writer = Bun.file(partial).writer()
        let received = 0
        try {
          for await (const chunk of response.body) {
            received += chunk.length
            if (received > bytes) throw new Error(`${name} is larger than expected`)
            hash.update(chunk)
            writer.write(chunk)
            await writer.flush()
          }
        } finally { await writer.end() }
        if (hash.digest('hex') !== sha256) throw new Error(`${name} is not the file that was checked for this version of bundsh`)
        renameSync(partial, join(this.root, name))
      } finally { rmSync(partial, { force: true }) }
    }
  }

  /** What only the preparation needs, and everything of an earlier version. */
  tidy(): void {
    for (const name of Object.keys(this.pins).filter(onlyForSetup)) rmSync(join(this.root, name), { force: true })
    for (const name of readdirSync(this.folder)) if (name !== VERSION) rmSync(join(this.folder, name), { recursive: true, force: true })
  }

  private addressOf(name: string, url: string): string { return this.mirror === '' ? url : `${this.mirror.replace(/\/+$/u, '')}/${name}` }

  private intact(name: string): boolean {
    const file = join(this.root, name)
    const { sha256, bytes } = this.pins[name] as Pin
    if (statSync(file, { throwIfNoEntry: false })?.size !== bytes) return false
    return createHash('sha256').update(readFileSync(file)).digest('hex') === sha256
  }
}
