/**
 * Puts `assets/desktop/icon.icns` together from `assets/desktop/artwork`. Needs a Mac, and `rsvg-convert` from librsvg.
 * The other two icons there are finished files, which nothing makes again.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const icons = resolve(import.meta.dir, '../assets/desktop')
const temp = mkdtempSync(join(tmpdir(), 'bundsh-icons-'))

function run(...command: string[]): void {
  const { exitCode, stderr } = Bun.spawnSync(command, { stderr: 'pipe' })
  if (exitCode !== 0) throw new Error(`${command.join(' ')}\n${stderr.toString()}`)
}

/** A layer without its outer element, so that it can be drawn inside another picture. All have 1024 x 1024 units. */
function layer(name: string): string {
  return readFileSync(join(icons, 'artwork', `${name}.svg`), 'utf8').replace(/^\s*<svg [^>]*>/u, '').replace(/<\/svg>\s*$/u, '')
}

/** macOS 26 shrinks an icon that has not exactly this shape, and puts it on a gray plate. */
function tile(foreground: string): string {
  const file = join(temp, `${foreground}.svg`)
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><clipPath id="tile"><rect x="100" y="100" width="824" height="824" rx="185"/></clipPath><g clip-path="url(#tile)"><g transform="translate(100 100) scale(${824 / 1024})">${layer('background')}${layer(foreground)}</g></g></svg>`)
  return file
}

try {
  const set = join(temp, 'icon.iconset')
  mkdirSync(set)
  const [small, large] = [tile('small'), tile('foreground')]
  for (const points of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const size = String(points * scale)
      run('rsvg-convert', '-w', size, '-h', size, points * scale <= 32 ? small : large, '-o', join(set, `icon_${points}x${points}${scale === 2 ? '@2x' : ''}.png`))
    }
  }
  run('iconutil', '-c', 'icns', set, '-o', join(icons, 'icon.icns'))
} finally {
  rmSync(temp, { recursive: true, force: true })
}
