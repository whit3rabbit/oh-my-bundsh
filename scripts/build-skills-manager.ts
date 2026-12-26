/**
 * Build the browser half of `packages/skills-manager` using Bun.build (no upstream/dsh-bun needed).
 * Run after editing `packages/skills-manager/src/client/*`; tests/skills-manager.test.ts checks `lib/client.js`.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const plugin = join(root, 'packages/skills-manager')
const entry = join(plugin, 'src/client/index.tsx')

export async function buildClient(outDir: string): Promise<string> {
  const result = await Bun.build({
    entrypoints: [entry],
    target: 'browser',
    format: 'cjs',
    minify: true,
    define: {
      'process.env.NODE_ENV': '"production"',
    },
    external: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'react-dom/client',
      '@deepseek-ai/dsh-client-ui-primitives',
      '@deepseek-ai/dsh-client-ui-primitives/client',
    ],
  })
  if (!result.success) {
    const details = result.logs.map(log => log.message).join('\n')
    throw new Error(`skills-manager client build failed:\n${details}`)
  }
  const output = result.outputs[0]
  if (!output) throw new Error('skills-manager client build produced no output.')
  const raw = await output.text()
  const wrapped = [
    'window.__ModuleLoader__.load({ id: "@bundsh/skills-manager", factory: (require) => {',
    'var module = { exports: {} };',
    'var exports = module.exports;',
    raw.trim(),
    'return module.exports;',
    '} });',
    '',
  ].join('\n')
  mkdirSync(outDir, { recursive: true })
  const outFile = join(outDir, 'client.js')
  writeFileSync(outFile, wrapped, 'utf8')
  return outFile
}

if (import.meta.main) {
  const lib = join(plugin, 'lib')
  rmSync(lib, { recursive: true, force: true })
  const outFile = await buildClient(lib)
  console.log(`packages/skills-manager/lib/client.js  ${Bun.file(outFile).size} bytes`)
}
