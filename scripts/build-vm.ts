/**
 * Bundle the runner of `packages/vm` with the pinned SDK of unkernel, as npm does not install the dependencies of a
 * bundled plugin. Run after editing `packages/vm/src`, or after changing the version. tests/vm.test.ts checks both files.
 *
 * Only the SDK, which is MIT. The kernel (GPL-2.0) is not in our package: /vm setup downloads it from its authors.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const plugin = resolve(import.meta.dir, '../packages/vm')

export async function buildRunner(outDir: string): Promise<string> {
  const result = await Bun.build({ entrypoints: [join(plugin, 'src/runner/vm-runner.ts')], root: plugin, target: 'bun', format: 'esm' })
  const [output] = result.outputs
  if (!result.success || !output) throw new Error(`vm runner build failed:\n${result.logs.map(log => log.message).join('\n')}`)
  const code = await output.text()
  const foreign = [...new Set([...code.matchAll(/^\/\/ .*node_modules\/((?:@[^/\n]+\/)?[^/\n]+)\/[^\n]*$/gmu)].map(match => match[1]))].filter(name => name !== 'unkernel')
  if (foreign.length > 0) throw new Error(`The runner now has code of ${foreign.join(', ')}, whose license is not in vm-runner.LICENSES.txt.`)
  const sdk = join(plugin, 'node_modules/unkernel')
  const { version } = JSON.parse(readFileSync(join(sdk, 'package.json'), 'utf8')) as { version: string }
  const outFile = join(outDir, 'vm-runner.js')
  mkdirSync(outDir, { recursive: true })
  writeFileSync(outFile, code)
  writeFileSync(join(outDir, 'vm-runner.LICENSES.txt'), `License of the code in vm-runner.js. Written by scripts/build-vm.ts.\n\nSDK of unkernel@${version} (MIT), from https://github.com/pithings/unkernel\n\n${readFileSync(join(sdk, 'LICENSE-MIT'), 'utf8').trim()}\n`)
  return outFile
}

if (import.meta.main) {
  const outFile = await buildRunner(join(plugin, 'lib'))
  console.log(`packages/vm/lib/vm-runner.js  ${Bun.file(outFile).size} bytes`)
}
