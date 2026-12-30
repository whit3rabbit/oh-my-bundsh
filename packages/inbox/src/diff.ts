/** Shows what a run changed in a file. */

/** Lines of difference, above which two texts count as wholly different. Keeps time and memory small. */
const MAX_EDITS = 1_500
const CONTEXT = 3
/** Characters that nobody sees, or that change how others look. Without the joiner that emoji are made with. */
const HIDDEN = /(?!\u200D)[\p{C}\p{Zl}\p{Zp}]/gu

/** Shows hidden characters as their number, so that a line does what it seems to do. */
export const reveal = (text: string): string => text.replaceAll(HIDDEN, char => char === '\n' || char === '\t' ? char : `[U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}]`)

type Line = readonly [mark: ' ' | '-' | '+', text: string]

/** The shortest way from one list to the other (Myers). */
function edits(a: readonly string[], b: readonly string[]): Line[] {
  const whole = (): Line[] => [...a.map((text): Line => ['-', text]), ...b.map((text): Line => ['+', text])]
  if (a.length === 0 || b.length === 0) return whole()
  const reach = Math.min(a.length + b.length, MAX_EDITS)
  const steps: Int32Array[] = []
  let far = new Int32Array(2 * reach + 3)
  for (let d = 0; d <= reach; d++) {
    steps.push(far.slice(reach + 1 - d, reach + 2 + d))
    for (let k = -d; k <= d; k += 2) {
      const at = k + reach + 1
      let x = k === -d || (k !== d && far[at - 1]! < far[at + 1]!) ? far[at + 1]! : far[at - 1]! + 1
      while (x < a.length && x - k < b.length && a[x] === b[x - k]) x++
      far[at] = x
      if (x < a.length || x - k < b.length) continue
      const lines: Line[] = []
      let [i, j] = [a.length, b.length]
      for (let step = d; step >= 0; step--) {
        const before = steps[step]!
        const get = (diagonal: number): number => before[diagonal + step] ?? 0
        const diagonal = i - j
        const from = diagonal === -step || (diagonal !== step && get(diagonal - 1) < get(diagonal + 1)) ? diagonal + 1 : diagonal - 1
        const [startI, startJ] = step === 0 ? [0, 0] : [get(from), get(from) - from]
        while (i > startI && j > startJ) { lines.push([' ', a[--i]!]); j-- }
        if (step === 0) break
        if (i > startI) lines.push(['-', a[--i]!])
        else if (j > startJ) lines.push(['+', b[--j]!])
      }
      return lines.reverse()
    }
  }
  return whole()
}

const linesOf = (text: string): string[] => {
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  else lines[lines.length - 1] += '\n\\ No newline at end of file'
  return lines
}

/** Like `git diff`, without its header. Hidden characters show as their number. */
export function diffOf(before: string, after: string): string {
  const [a, b] = [linesOf(before), linesOf(after)]
  let [start, end] = [0, 0]
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const lines: Line[] = [
    ...a.slice(Math.max(0, start - CONTEXT), start).map((text): Line => [' ', text]),
    ...edits(a.slice(start, a.length - end), b.slice(start, b.length - end)),
    ...a.slice(a.length - end, a.length - end + CONTEXT).map((text): Line => [' ', text]),
  ]
  let [oldLine, newLine] = [Math.max(0, start - CONTEXT) + 1, Math.max(0, start - CONTEXT) + 1]
  const near = new Uint8Array(lines.length)
  lines.forEach(([mark], at) => { if (mark !== ' ') near.fill(1, Math.max(0, at - CONTEXT), at + CONTEXT + 1) })
  const shown: string[] = []
  lines.forEach(([mark, text], at) => {
    if (near[at]) {
      if (at === 0 || !near[at - 1]) shown.push(`@@ -${oldLine} +${newLine} @@`)
      shown.push(mark + reveal(text))
    }
    if (mark !== '+') oldLine++
    if (mark !== '-') newLine++
  })
  return shown.join('\n')
}
