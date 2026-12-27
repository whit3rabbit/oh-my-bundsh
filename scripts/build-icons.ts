/** Draws the icons of the desktop window in `assets/desktop` from the logo. Needs a Mac, and `rsvg-convert` from librsvg. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dir, '..')
const logo = join(root, 'assets/ohmybundsh-icon.svg')
const out = join(root, 'assets/desktop')
const temp = mkdtempSync(join(tmpdir(), 'bundsh-icons-'))

function run(...command: string[]): void {
  const { exitCode, stderr } = Bun.spawnSync(command, { stderr: 'pipe' })
  if (exitCode !== 0) throw new Error(`${command.join(' ')}\n${stderr.toString()}`)
}

function png(svg: string, size: number, to: string): string {
  run('rsvg-convert', '-w', String(size), '-h', String(size), svg, '-o', to)
  return to
}

try {
  mkdirSync(out, { recursive: true })
  png(logo, 256, join(out, 'icon.png'))

  // macOS shrinks a picture without this shape and puts it on a gray one.
  const inner = readFileSync(logo, 'utf8').replace(/^[^]*?<\/title>/u, '').replace(/<\/svg>\s*$/u, '')
  const plate = join(temp, 'plate.svg')
  writeFileSync(plate, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect x="100" y="100" width="824" height="824" rx="185" fill="#fff"/><g transform="translate(172 172) scale(${680 / 1100})">${inner}</g></svg>`)
  const set = join(temp, 'icon.iconset')
  mkdirSync(set)
  for (const size of [16, 32, 128, 256, 512]) {
    png(plate, size, join(set, `icon_${size}x${size}.png`))
    png(plate, size * 2, join(set, `icon_${size}x${size}@2x.png`))
  }
  run('iconutil', '-c', 'icns', set, '-o', join(out, 'icon.icns'))

  // An .ico is a list of pictures, which may be PNG files.
  const sizes = [16, 32, 48, 256]
  const pictures = sizes.map(size => readFileSync(png(logo, size, join(temp, `${size}.png`))))
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  for (const [index, picture] of pictures.entries()) {
    const at = 6 + 16 * index
    // 0 stands for 256.
    header.writeUInt8((sizes[index] as number) % 256, at)
    header.writeUInt8((sizes[index] as number) % 256, at + 1)
    header.writeUInt16LE(1, at + 4)
    header.writeUInt16LE(32, at + 6)
    header.writeUInt32LE(picture.length, at + 8)
    header.writeUInt32LE(offset, at + 12)
    offset += picture.length
  }
  writeFileSync(join(out, 'icon.ico'), Buffer.concat([header, ...pictures]))
} finally {
  rmSync(temp, { recursive: true, force: true })
}
