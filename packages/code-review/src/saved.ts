import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** The last report of each session, as Markdown files that survive a restart. */
export class SavedReports {
  constructor(private readonly directory: string) {}

  private path(session: string): string {
    // A session id is not guaranteed to be a safe file name.
    return join(this.directory, `${createHash('sha256').update(session).digest('hex')}.md`)
  }

  async read(session: string): Promise<string | undefined> {
    try {
      return await readFile(this.path(session), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
  }

  async write(session: string, text: string): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    // Reports quote source code, so other users of this computer cannot read them.
    const temporary = `${this.path(session)}.${randomUUID()}.tmp`
    try {
      await writeFile(temporary, text, { mode: 0o600, flag: 'wx' })
      await rename(temporary, this.path(session))
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => {})
      throw error
    }
  }
}
