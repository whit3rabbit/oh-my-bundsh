/** The `bundsh` profile: dsh-bun's Web profile plus our bundle. */
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PROFILE = 'bundsh'
export const BUNDLE = '@bundsh/bundle'
/** The engine's own add-on. Its Plugins page switches it through the same list, so the two always agree. */
export const BROWSER = '@deepseek-ai/dsh-browser-bundle'
export const BROWSER_ROW = 'browser-cdp'

interface Manifest {
  dsh?: { profile?: { bundles?: string[] } }
  dependencies?: Record<string, string>
  /** Whether this profile was given the browser, so that it does not return after the user turned it off. */
  bundsh?: { browser?: true }
}

export function profileDir(home: string): string {
  return join(home, 'profiles', PROFILE)
}

/** Link one package into the profile, unless the user installed a real copy there. */
function link(modules: string, name: string, target: string): void {
  const path = join(modules, name)
  const existing = lstatSync(path, { throwIfNoEntry: false })
  if (existing && !existing.isSymbolicLink()) return
  mkdirSync(dirname(path), { recursive: true })
  rmSync(path, { force: true })
  symlinkSync(target, path, 'junction')
}

export function save(file: string, text: string): void {
  // An interrupted write would leave a file that stops the engine from starting.
  const partial = `${file}.${process.pid}.partial`
  writeFileSync(partial, text)
  renameSync(partial, file)
}

function readManifest(home: string): Manifest {
  return JSON.parse(readFileSync(join(profileDir(home), 'package.json'), 'utf8')) as Manifest
}

/** Switch the engine's browser on or off, as its Plugins page does. */
export function setBrowser(home: string, on: boolean): void {
  const manifest = readManifest(home)
  const others = (manifest.dsh?.profile?.bundles ?? []).filter(name => name !== BROWSER)
  const bundles = on ? [...others, BROWSER] : others
  const changed: Manifest = {
    ...manifest, dsh: { ...manifest.dsh, profile: { ...manifest.dsh?.profile, bundles } }, bundsh: { ...manifest.bundsh, browser: true },
  }
  save(join(profileDir(home), 'package.json'), `${JSON.stringify(changed, undefined, 2)}\n`)
}

/** Give a profile the browser once. By default the engine's browser opens only this computer's sites; ours asks about each other one. */
function offerBrowser(home: string): void {
  const { bundsh, dsh } = readManifest(home)
  // A profile without our bundle is one the user composed.
  if (bundsh?.browser || !dsh?.profile?.bundles?.includes(BUNDLE)) return
  const patch = join(profileDir(home), 'cordis.patch.yml')
  const mine = existsSync(patch) ? readFileSync(patch, 'utf8') : ''
  if (!mine.includes(BROWSER_ROW)) {
    // An empty list and an entry cannot stand in the same file.
    const kept = mine.replace(/^\[\][ \t]*(?:\r?\n|$)/mu, '')
    save(patch, `${kept}${kept && !kept.endsWith('\n') ? '\n' : ''}- id: ${BROWSER_ROW}\n  config:\n    localOnly: false\n`)
  }
  setBrowser(home, true)
}

/** Create the profile once and add the browser once, then only refresh the links to the packages this launcher was installed with. */
export function prepareProfile(home: string): void {
  const dir = profileDir(home)
  const manifest = join(dir, 'package.json')
  mkdirSync(home, { recursive: true, mode: 0o700 })
  mkdirSync(dir, { recursive: true })
  if (!existsSync(manifest)) {
    const bundles = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', BUNDLE]
    writeFileSync(manifest, `${JSON.stringify({ name: 'dsh-profile-bundsh', private: true, dsh: { profile: { bundles } } }, undefined, 2)}\n`)
  }
  offerBrowser(home)
  const modules = join(dir, 'node_modules')
  const bundleDir = dirname(fileURLToPath(import.meta.resolve(`${BUNDLE}/package.json`)))
  link(modules, BUNDLE, bundleDir)
  // The compiled engine looks for plugins in the profile only, not in the dependencies of the bundle that lists them.
  const { dependencies } = JSON.parse(readFileSync(join(bundleDir, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
  for (const name of Object.keys(dependencies)) {
    link(modules, name, dirname(Bun.resolveSync(`${name}/package.json`, bundleDir)))
  }
}

export function hasOwnPlugins(home: string): boolean {
  return Object.keys(readManifest(home).dependencies ?? {}).length > 0
}
