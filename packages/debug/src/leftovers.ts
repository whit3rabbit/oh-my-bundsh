/**
 * Finds what a debugger started. Some debuggers put the program into a process group of its own, which the engine's
 * cleanup does not reach. So each session gets a mark in its environment, which every process below it inherits.
 */
import { readdir, readFile } from 'node:fs/promises'

export const MARK = 'BUNDSH_DEBUG_SESSION'

export interface Entry { pid: number; parent: number; group: number; started: string; marked: boolean }

/** Every process of this machine. Empty where there is no way to ask. */
async function processes(mark: string): Promise<Entry[]> {
  const wanted = `${MARK}=${mark}`
  if (process.platform === 'linux') {
    const names = (await readdir('/proc').catch(() => [] as string[])).filter(name => /^\d+$/u.test(name))
    const found: Entry[] = []
    let next = 0
    const worker = async (): Promise<void> => {
      while (next < names.length) {
        const name = names[next++]!
        try {
          const stat = await readFile(`/proc/${name}/stat`, 'latin1')
          // The name of the program is in parentheses, and can contain anything. State, parent and group follow it.
          const close = stat.lastIndexOf(')')
          if (close < 0) continue
          const fields = stat.slice(close + 2).split(' ')
          const parent = Number(fields[1])
          const group = Number(fields[2])
          if (!Number.isFinite(parent) || !Number.isFinite(group)) continue
          const environment = await readFile(`/proc/${name}/environ`, 'latin1').catch(() => '')
          found.push({ pid: Number(name), parent, group, started: fields[19] ?? '', marked: environment.split('\0').includes(wanted) })
        } catch {
          // Process exited mid-read or belongs to another user.
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(32, names.length) }, worker))
    return found
  }
  if (process.platform !== 'darwin') return []
  const proc = Bun.spawn(['/bin/ps', '-axwwE', '-o', 'pid=,ppid=,pgid=,lstart=,command='], { env: { LC_ALL: 'C' }, stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' })
  const timer = setTimeout(() => { proc.kill() }, 5000)
  let stdout = ''
  try {
    stdout = await new Response(proc.stdout).text()
    await proc.exited
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
  return stdout.split('\n').flatMap((line) => {
    const [, pid, parent, group, started, command] = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+\s+\S+\s+\S+\s+\S+\s+\S+)\s+(.*)$/u.exec(line) ?? []
    return pid === undefined ? [] : [{
      pid: Number(pid), parent: Number(parent), group: Number(group), started: started ?? '', marked: ` ${command} `.includes(` ${wanted} `),
    }]
  })
}

/** The marked processes, and those in their groups or below them, as Apple's programs do not show their environment. */
export function family(all: Entry[], self = process.pid): Entry[] {
  const own = all.find(({ pid }) => pid === self)
  const protectedPid = (pid: number): boolean => pid <= 1 || pid === self || pid === own?.parent
  const protectedGroup = (group: number): boolean => group <= 1 || group === own?.group
  const found = new Set(all.filter(({ pid, marked }) => marked && !protectedPid(pid)))
  for (let size = -1; size !== found.size;) {
    size = found.size
    const pids = new Set([...found].map(({ pid }) => pid))
    const groups = new Set([...found].map(({ group }) => group).filter(group => !protectedGroup(group)))
    for (const entry of all) {
      if (protectedPid(entry.pid)) continue
      if (pids.has(entry.parent) || groups.has(entry.group)) found.add(entry)
    }
  }
  return [...found].filter(({ pid, group }) => !protectedPid(pid) && !protectedGroup(group))
}

export const findFamily = async (mark: string): Promise<Entry[]> => family(await processes(mark))

/** End what is left of a session. `before` is what it consisted of when it was asked to end. */
export async function endLeftovers(mark: string, before: Entry[]): Promise<void> {
  const known = new Set(before.map(({ pid, started }) => `${pid} ${started}`))
  // A process can start another one while we look, so look again.
  for (let round = 0; round < 5; round++) {
    const all = await processes(mark)
    // The start time tells a process from a later one with the same number.
    const left = family(all.map(entry => known.has(`${entry.pid} ${entry.started}`) ? { ...entry, marked: true } : entry))
    if (left.length === 0) return
    for (const { pid } of left) {
      try {
        process.kill(pid, 'SIGKILL')
      } catch { /* gone already */ }
    }
    await Bun.sleep(20)
  }
}
