/** The `bundsh` profile: dsh-bun's Web profile plus our bundle. */
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PROFILE = 'bundsh'
export const BUNDLE = '@bundsh/bundle'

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

/** Create the profile once, then only refresh the links to the packages this launcher was installed with. */
export function prepareProfile(home: string): void {
  const dir = profileDir(home)
  const manifest = join(dir, 'package.json')
  mkdirSync(home, { recursive: true, mode: 0o700 })
  mkdirSync(dir, { recursive: true })
  if (!existsSync(manifest)) {
    const bundles = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', BUNDLE]
    writeFileSync(manifest, `${JSON.stringify({ name: 'dsh-profile-bundsh', private: true, dsh: { profile: { bundles } } }, undefined, 2)}\n`)
  }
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
  const { dependencies = {} } = JSON.parse(readFileSync(join(profileDir(home), 'package.json'), 'utf8')) as { dependencies?: object }
  return Object.keys(dependencies).length > 0
}
