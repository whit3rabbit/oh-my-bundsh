/** Download the files of the Linux VM (171 MB) into dist/vm-files, for the test of tests/vm.test.ts that starts a real one. */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PINS } from '../packages/vm/src/pins.ts'

const folder = resolve(import.meta.dir, '../dist/vm-files')
mkdirSync(folder, { recursive: true })
for (const [name, { url, sha256 }] of Object.entries(PINS)) {
  const file = join(folder, name)
  const right = (bytes: Uint8Array): boolean => createHash('sha256').update(bytes).digest('hex') === sha256
  if (existsSync(file) && right(readFileSync(file))) continue
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!right(bytes)) throw new Error(`${url} is not the file that packages/vm/src/pins.ts names`)
  writeFileSync(file, bytes)
  console.log(`dist/vm-files/${name}  ${bytes.length} bytes`)
}
