/**
 * Draws the pixel whale that bundsh had until 0.0.7, from the pixel maps below, as `spritesheet.png` in
 * `packages/pet/pets/whale`. The plugin uses the `spritesheet.webp` there, so do not commit this one.
 * tests/pet.test.ts uses the picture as a pet of the user.
 */
import { join, resolve } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

/** One character for each pixel. A space is transparent. The blues and the bun are those of assets/ohmybundsh.svg. */
const COLORS: Record<string, string> = {
  K: '031524', B: '078ffb', D: '0669c4', L: 'b8e6fc', S: '86c4ea', W: 'ffffff', P: 'ff7b72',
  T: '00dfcd', N: 'fdeedb', n: 'd0a578', Y: 'ffc53d', R: 'e5484d', G: '9aa6b8',
}
/** Sheet pixels for each of ours. */
const SCALE = 6
const CELL = { width: 192, height: 208 }
const COLUMNS = 8

const BODY = [
  '       KKKKKKKKKK       ',
  '     KKBBBBBBBBBBKK     ',
  '    KBBBBBBBBBBBBBBK    ',
  '   KBBBBBBBBBBBBBBBBK   ',
  '  KBBBBBBBBBBBBBBBBBBK  ',
  '  KBBBBBBBBBBBBBBBBBBK  ',
  '  KBBBBBBBBBBBBBBBBBBK  ',
  '  KBBBBBBBBBBBBBBBBBBK  ',
  '  KBBBBBBBBBBBBBBBBBBK  ',
  '  KBBBBLLLLLLLLLLBBBBK  ',
  '  KBBLLLLLLLLLLLLLLBBK  ',
  '  KDLLSLLLSLLSLLLSLLDK  ',
  '   KDLSLLLSLLSLLLSLDK   ',
  '    KKLLLLLLLLLLLLKK    ',
  '      KKKKKKKKKKKK      ',
]
const TAIL = [
  ' KK  KK ',
  'KBBKKBBK',
  'KBBBBBBK',
  ' KBBBBK ',
  '  KBBK  ',
  '  KBBBK ',
  '   KBBBK',
]
const FLIPPER = [' KKK', 'KBBK', 'KBBK', ' KK ']
const RAISED = [' KK ', 'KBBK', 'KBBK', ' KBBK', '  KBK']
const SPOUT = [
  ['TT  TT', ' TTTT ', '  TT  '],
  ['TT  TT', 'T TT T', '  TT  '],
  ['      ', ' T  T ', '  TT  '],
]
const EYES = {
  open: ['KK      KK', 'KW      KW', 'KK      KK'],
  shut: ['          ', 'KKK    KKK', '          '],
  happy: [' K      K ', 'K K    K K', '          '],
  hurt: ['K K    K K', ' K      K ', 'K K    K K'],
  down: ['          ', 'KK      KK', 'KW      KW'],
}
const MOUTHS = {
  smile: ['K  K', ' KK '],
  laugh: ['KKKKKK', 'KPPPPK', ' KKKK '],
  sad: [' KK ', 'K  K'],
  small: ['KK'],
}
const BUN = [
  '   KK   ',
  '  KNnK  ',
  ' KNnNnK ',
  'KNNnNNNK',
  'KNKNNKNK',
  'KNNNNNNK',
  ' KKKKKK ',
]
const BITTEN = [
  '   KK   ',
  '  KNnK  ',
  ' KNnK   ',
  'KNNK    ',
  'KNKNK   ',
  'KNNNNKKK',
  ' KKKKKK ',
]
const SIGN = [
  'KKKKKKKKK',
  'KWWWRWWWK',
  'KWWWRWWWK',
  'KWWWRWWWK',
  'KWWWWWWWK',
  'KWWWRWWWK',
  'KKKKKKKKK',
  '   KnK   ',
  '   KnK   ',
  '   KnK   ',
]
const LAPTOP = [
  'KKKKKKKKKKKK',
  'KGGGGGGGGGGK',
  'KGGGGYYGGGGK',
  'KGGGGGGGGGGK',
  'KKKKKKKKKKKK',
]
const PAPER = [
  'KKKKKKKKKK',
  'KWWWWWWWWK',
  'KWGGGGGWWK',
  'KWWWWWWWWK',
  'KWGGGGGGWK',
  'KWWWWWWWWK',
  'KKKKKKKKKK',
]

type Map = readonly string[]
class Cell {
  readonly width = CELL.width / SCALE
  readonly height = Math.ceil(CELL.height / SCALE)
  readonly pixels: string[][] = Array.from({ length: this.height }, () => Array<string>(this.width).fill(' '))

  put(map: Map, x: number, y: number): this {
    map.forEach((line, dy) => [...line].forEach((pixel, dx) => {
      if (pixel === ' ') return
      const row = this.pixels[y + dy]
      if (!row || x + dx < 0 || x + dx >= this.width) throw new Error(`"${line}" does not fit at ${x},${y}`)
      row[x + dx] = pixel
    }))
    return this
  }

  mirrored(): Cell {
    const cell = new Cell()
    this.pixels.forEach((row, y) => { cell.pixels[y] = [...row].reverse() })
    return cell
  }
}

interface Pose {
  /** How far it is off the ground. */
  up?: number
  eyes?: keyof typeof EYES
  mouth?: keyof typeof MOUTHS
  spout?: number
  /** Moves the face, as if it looked there. */
  look?: number
  /** Which flippers are raised. */
  raise?: 'left' | 'right' | 'both'
  /** Moves the end of the tail. */
  wag?: number
}

function whale({ up = 0, eyes = 'open', mouth = 'smile', spout, look = 0, raise, wag = 0 }: Pose): Cell {
  const cell = new Cell()
  const [x, y] = [4, 18 - up]
  cell.put(TAIL, x - 3 + wag, y - 4)
  if (spout !== undefined) cell.put(SPOUT[spout] as Map, x + 9, y - 3)
  cell.put(BODY, x, y)
  const face = x + 7 + look
  cell.put(EYES[eyes], face, y + 3)
  const map = MOUTHS[mouth]
  cell.put(map, face + 5 - Math.ceil((map[0] as string).length / 2), y + 6)
  const [left, right] = [raise === 'left' || raise === 'both', raise === 'right' || raise === 'both']
  if (left) cell.put(RAISED.map(line => [...line.padEnd(5)].join('')), x - 1, y + 4)
  else cell.put(FLIPPER, x - 1, y + 8)
  if (right) cell.put(RAISED.map(line => [...line.padEnd(5)].reverse().join('')), x + 20, y + 4)
  else cell.put(FLIPPER.map(line => [...line].reverse().join('')), x + 21, y + 8)
  return cell
}

const swim = (frame: number): Cell => {
  const cell = whale({ up: [0, 1, 2, 3, 3, 2, 1, 0][frame], look: 2, wag: frame % 4 < 2 ? 0 : 1, eyes: 'open', mouth: 'smile', raise: frame % 4 < 2 ? 'right' : undefined })
  cell.put(['GGG'.slice(frame % 3)], 0, 24 + frame % 3).put(['GG'], 0, 30)
  return cell
}

/** One function for each row of the sheet, in the order of the format, and the number of its frames. */
const ROWS: [number, (frame: number) => Cell][] = [
  // idle
  [6, frame => whale({ up: [0, 0, 1, 1, 1, 0][frame], eyes: frame === 4 ? 'shut' : 'open', spout: [2, 1, 0, 1, 2, undefined][frame], wag: frame > 2 ? 1 : 0 })],
  // running-right, running-left
  [8, swim],
  [8, frame => swim(frame).mirrored()],
  // waving
  [4, frame => whale({ eyes: 'happy', mouth: 'laugh', raise: frame % 2 ? undefined : 'right', spout: frame % 3, up: frame % 2 })],
  // jumping: it catches a bun
  [5, (frame) => {
    const cell = whale({ up: [0, 5, 9, 4, 0][frame], eyes: frame < 2 ? 'open' : 'happy', mouth: frame === 4 ? 'small' : 'laugh', raise: 'both' })
    if (frame === 0) cell.put(BUN, 12, 5)
    if (frame === 1) cell.put(BUN, 12, 4)
    if (frame === 2) cell.put(BITTEN, 12, 1)
    if (frame === 4) cell.put(['Y'], 5, 9).put(['Y'], 27, 8).put(['Y'], 16, 11)
    return cell
  }],
  // failed
  [8, frame => whale({ eyes: 'hurt', mouth: 'sad', look: [0, 1, 0, -1, 0, 0, 0, 0][frame] }).put(['L', 'L'], 24, 17 + frame % 4).put([frame % 4 < 2 ? 'Y  Y' : ' YY '], 14, 14)],
  // waiting: it holds up a sign
  [6, (frame) => {
    const lift = [0, 1, 1, 0, 0, 0][frame] as number
    return whale({ raise: 'right', eyes: frame === 5 ? 'shut' : 'open', mouth: 'small', look: 1 }).put(SIGN, 22, 13 - lift)
  }],
  // running: it works at a computer
  [6, frame => whale({ eyes: 'down', mouth: 'small', up: frame % 3 === 1 ? 1 : 0, spout: frame % 3 }).put(LAPTOP, 10, 28).put(['KKK', 'KBK'], frame % 2 ? 8 : 9, 30).put(['KKK', 'KBK'], frame % 2 ? 20 : 21, 30)],
  // review: it reads
  [6, frame => whale({ eyes: frame === 5 ? 'shut' : 'down', mouth: 'smile', look: [-1, -1, 0, 0, 1, 1][frame] }).put(PAPER, 11, 27)],
]

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)]
  length.writeUInt32BE(data.length)
  check.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, check])
}

/** The sheet as a PNG with a palette. */
export function drawWhale(): Buffer {
  const [width, height] = [CELL.width * COLUMNS, CELL.height * ROWS.length]
  const keys = [' ', ...Object.keys(COLORS)]
  // Each line starts with a byte for its filter, which is none.
  const lines = Buffer.alloc((width + 1) * height)
  ROWS.forEach(([frames, draw], row) => {
    for (let column = 0; column < frames; column++) {
      const { pixels } = draw(column)
      for (let y = 0; y < CELL.height; y++) {
        for (let x = 0; x < CELL.width; x++) {
          const pixel = pixels[Math.floor(y / SCALE)]?.[Math.floor(x / SCALE)] ?? ' '
          lines[(row * CELL.height + y) * (width + 1) + 1 + column * CELL.width + x] = keys.indexOf(pixel)
        }
      }
    }
  })
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 3], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', header),
    chunk('PLTE', Buffer.from(`000000${Object.values(COLORS).join('')}`, 'hex')),
    chunk('tRNS', Buffer.from([0])),
    chunk('IDAT', deflateSync(lines, { level: 9 })),
    chunk('IEND', new Uint8Array()),
  ])
}

if (import.meta.main) {
  const file = resolve(import.meta.dir, '../packages/pet/pets/whale/spritesheet.png')
  await Bun.write(file, drawWhale())
  console.log(`${join('packages/pet/pets/whale/spritesheet.png')}  ${Bun.file(file).size} bytes`)
}
