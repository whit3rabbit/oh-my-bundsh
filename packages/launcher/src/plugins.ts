/** Shows the plugins that ship with bundsh and turns each one on or off for this user. */
import { existsSync, lstatSync, readFileSync, rmSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { programLines, type Program } from './programs.ts'
import { BROWSER_ROW, BUNDLE, PROFILE, profileDir, save as write, setBrowser } from './profile.ts'

interface Row { id: string; name: string; disabled?: boolean }
export interface Plugin { id: string; short: string; description: string; onByDefault: boolean; on: boolean }

/** The composed configuration, so a change made anywhere, by hand or in the Web UI, is seen. */
async function composed(engine: string, home: string): Promise<string> {
  const child = Bun.spawn([engine, '--profile', PROFILE, '--dump-config'], {
    env: { ...process.env, DSH_HOME: home }, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe',
  })
  const [out, error, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  if (code !== 0) throw new Error(/^error: (.+)$/mu.exec(error)?.[1] ?? `the engine could not read the profile (exit ${code})`)
  return out
}

function isOn(config: string, id: string): boolean {
  const lines = config.split('\n')
  const start = lines.indexOf(`- id: ${id}`)
  if (start < 0) return false
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(line => !line.startsWith(' '))
  return !rest.slice(0, end < 0 ? undefined : end).includes('  disabled: true')
}

const bundle = import.meta.resolve(`${BUNDLE}/package.json`)

/** The plugins that ship with bundsh, as the bundle lists them. */
function shipped(): Row[] {
  const patch = Bun.YAML.parse(readFileSync(new URL('cordis.patch.yml', bundle), 'utf8')) as { insert: Row[] }[]
  return patch.flatMap(entry => entry.insert)
}

const shortName = (id: string): string => id.replace(/^bundsh-/u, '')

/** Plugins that are part of another one now. */
const MERGED: Record<string, string> = { rewind: 'commands', speed: 'context', stats: 'session-info' }

/**
 * Remove what an earlier version left in the profile for a plugin that is part of another one now: its link, which leads
 * nowhere, and the switch, about which the engine would warn at every start. The plugin it moved into is not turned off
 * instead, because the user never asked for that.
 */
export function forgetMerged(home: string): void {
  const file = join(profileDir(home), 'cordis.patch.yml')
  const before = existsSync(file) ? readFileSync(file, 'utf8') : ''
  let text = before
  for (const short of Object.keys(MERGED)) {
    const link = join(profileDir(home), 'node_modules/@bundsh', short)
    // A real directory is a package that the user installed.
    if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) {
      try {
        unlinkSync(link)
      } catch (error) {
        // Another bundsh that started at the same time was faster.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    const id = `bundsh-${short}`
    if (text.includes(id)) text = withOverride(text, id, true, true)
  }
  if (text !== before) save(file, text)
}

const manifestOf = (name: string): { description: string; bundsh?: { programs?: Program[] } } =>
  JSON.parse(readFileSync(Bun.resolveSync(`${name}/package.json`, fileURLToPath(new URL('.', bundle))), 'utf8')) as ReturnType<typeof manifestOf>

/** Which programs a plugin needs, and which of them are there. Empty for a plugin that needs none. */
export function programsOf(wanted: string): string[] {
  const row = shipped().find(({ id }) => shortName(id) === shortName(wanted.replace(/^@bundsh\//u, '')))
  return row ? programLines(manifestOf(row.name).bundsh?.programs ?? []) : []
}

/** Shown at the first start, because setup asks nothing. */
export function pluginHint(): string {
  const off = shipped().filter(({ disabled }) => disabled).map(({ id }) => shortName(id))
  const which = off.length > 0 ? `All plugins except ${new Intl.ListFormat('en').format(off)} are on.` : 'All plugins are on.'
  return `${which} To change that, open Plugins in the Web UI, or run: bundsh plugin list`
}

export async function listPlugins(engine: string, home: string): Promise<Plugin[]> {
  const config = await composed(engine, home)
  const plugins = shipped().map(({ id, name, disabled }) => {
    const { description } = manifestOf(name)
    return { id, short: shortName(id), description, onByDefault: disabled !== true, on: isOn(config, id) }
  })
  const browser = { id: BROWSER_ROW, short: 'browser', description: 'The agent opens and uses web pages in your installed Chrome, Edge, Brave or Chromium', onByDefault: true, on: isOn(config, BROWSER_ROW) }
  return [...plugins, browser].sort((a, b) => a.short < b.short ? -1 : 1)
}

/**
 * The Plugins page of the Web UI writes its switches into an empty file as one list on a line. Give each its own two
 * lines, which this command can edit. A list that holds more, or a comment, stays as it is.
 */
function separateLines(text: string): string {
  const list = /^(?:[ \t]*(?:#.*)?\r?\n)*(?=\[)/u.exec(text)?.[0].length
  if (list === undefined || text.includes('#', list)) return text
  let rows: unknown
  try { rows = Bun.YAML.parse(text) } catch { return text }
  const isSwitch = (row: unknown): row is Row => typeof row === 'object' && row !== null && Object.keys(row).length === 2
    && 'id' in row && /^[a-z][\w-]*$/u.test(String(row.id)) && 'disabled' in row && typeof row.disabled === 'boolean'
  if (!Array.isArray(rows) || rows.length === 0 || !rows.every(isSwitch)) return text
  return text.slice(0, list) + rows.map(({ id, disabled }) => `- id: ${id}\n  disabled: ${disabled}\n`).join('')
}

/** The patch text with our own override for `id` replaced, or dropped when the bundle's default already gives `on`. */
export function withOverride(text: string, id: string, on: boolean, onByDefault: boolean): string {
  // Only the exact two lines this command writes. An override that says more is the user's, and is left alone.
  const ours = new RegExp(`^- id: ${id}\\r?\\n  disabled: (?:true|false)[ \\t]*(?:\\r?\\n(?![ \\t])|(?![^]))`, 'gmu')
  let result = separateLines(text).replace(ours, '').replace(/^\[\][ \t]*(?:\r?\n|$)/mu, '')
  if (on !== onByDefault) {
    if (result && !result.endsWith('\n')) result += '\n'
    return `${result}- id: ${id}\n  disabled: ${!on}\n`
  }
  // The engine rejects a patch file that has no list in it.
  const empty = result.split('\n').every(line => /^\s*(?:#|$)/u.test(line))
  return empty && result.trim() ? `${result.trimEnd()}\n[]\n` : empty ? '' : result
}

function save(file: string, text: string): void {
  if (text) write(file, text)
  else rmSync(file, { force: true })
}

/** @returns whether anything had to change. */
export async function setPlugin(engine: string, home: string, wanted: string, on: boolean): Promise<boolean> {
  const plugins = await listPlugins(engine, home)
  const plugin = plugins.find(({ id, short }) => [short, id, `@bundsh/${short}`].includes(wanted))
  const short = shortName(wanted.replace(/^@bundsh\//u, ''))
  const into = Object.hasOwn(MERGED, short) ? MERGED[short] : undefined
  if (!plugin && into) throw new Error(`${short} is part of ${into} now. To turn both on or off, use: bundsh plugin enable ${into}, or disable ${into}`)
  if (!plugin) throw new Error(`no plugin named "${wanted}" ships with bundsh. Choose from: ${plugins.map(({ short }) => short).join(', ')}`)
  if (plugin.on === on) return false
  if (plugin.id === BROWSER_ROW) {
    setBrowser(home, on)
    if (await composed(engine, home).then(config => isOn(config, plugin.id)) === on) return true
    setBrowser(home, !on)
    throw new Error(`your own settings decide this for browser. Nothing was changed. Edit ${join(profileDir(home), 'cordis.patch.yml')}`)
  }
  const file = join(profileDir(home), 'cordis.patch.yml')
  const before = existsSync(file) ? readFileSync(file, 'utf8') : ''
  save(file, withOverride(before, plugin.id, on, plugin.onByDefault))
  // The user may have written another override for this plugin, which the engine applies as well.
  const worked = await composed(engine, home).then(config => isOn(config, plugin.id) === on, () => false)
  if (!worked) {
    save(file, before)
    throw new Error(`your own settings decide this for ${plugin.short}. Nothing was changed. Edit ${file}`)
  }
  return true
}
