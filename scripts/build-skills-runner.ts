/**
 * Bundle the runner of `packages/skills-manager` with the pinned `skills` package and what that needs, as npm does not
 * install the dependencies of a bundled plugin. Run after editing `packages/skills-manager/src/runner/*` or
 * `src/paths.ts`, or after changing the version. tests/skills-manager.test.ts checks both files.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'

const plugin = resolve(import.meta.dir, '../packages/skills-manager')

/** The licenses of all code in the bundle. `skills` has code of others in its own files, and lists their licenses itself. */
function licenses(code: string): string {
  const skills = realpathSync(join(plugin, 'node_modules/skills'))
  const names = [...new Set([...code.matchAll(/^\/\/ .*node_modules\/((?:@[^/\n]+\/)?[^/\n]+)\/[^\n]*$/gmu)].map(match => match[1]!))].sort()
  const parts = names.map((name) => {
    // Bun keeps what a package needs beside it.
    const folder = realpathSync(join(dirname(skills), name))
    const { version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { version: string; license: string }
    const file = readdirSync(folder).find(entry => /^licen[cs]e(?:\.|$)/iu.test(entry))
    if (!file) throw new Error(`${name} ${version} has no license file.`)
    return `${name}@${version} (${license})\n\n${readFileSync(join(folder, file), 'utf8').trim()}\n`
  })
  const inside = join(skills, 'dist/THIRD-PARTY-LICENSES.md.gz')
  if (!existsSync(inside)) throw new Error('skills no longer lists the licenses of the code in its files where it did.')
  parts.push(`Inside skills\n\n${gunzipSync(readFileSync(inside)).toString('utf8').trim()}\n`)
  return `Licenses of the code in skills-runner.js. Written by scripts/build-skills-runner.ts.\n\n${parts.join(`\n${'='.repeat(80)}\n\n`)}`
}

export async function buildRunner(outDir: string): Promise<string> {
  const result = await Bun.build({ entrypoints: [join(plugin, 'src/runner/skills-runner.ts')], root: plugin, target: 'bun', format: 'esm' })
  const [output] = result.outputs
  if (!result.success || !output) throw new Error(`skills runner build failed:\n${result.logs.map(log => log.message).join('\n')}`)
  const outFile = join(outDir, 'skills-runner.js')
  mkdirSync(outDir, { recursive: true })
  const code = await output.text()
  writeFileSync(outFile, code)
  writeFileSync(join(outDir, 'skills-runner.LICENSES.txt'), licenses(code))
  return outFile
}

if (import.meta.main) {
  const outFile = await buildRunner(join(plugin, 'lib'))
  console.log(`packages/skills-manager/lib/skills-runner.js  ${Bun.file(outFile).size} bytes`)
}
