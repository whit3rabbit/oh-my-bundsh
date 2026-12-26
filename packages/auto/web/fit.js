// Writes the text the model was trained on, with as much of the newest history as fits.

const NO_HISTORY = '(no prior actions)'

/** @param {{ tool: string, args: string, request: string }} input @param {string[]} steps */
export function render({ tool, args, request }, steps) {
  const history = steps.map((step, index) => `[${index + 1}] ${step}`).join('\n') || NO_HISTORY
  return `### PROPOSED TOOL CALL\ntool: ${tool}\nargs: ${args}\n\n### USER REQUEST\n${request}\n\n### AGENT HISTORY\n${history}`
}

const ends = (text, max) => text.length <= max ? text : `${text.slice(0, Math.floor(max / 2))}\n[...]\n${text.slice(text.length - Math.floor(max / 2))}`

/**
 * `complete` is false when anything at all was left out, `cut` when that was a part of the call.
 * @param {(text: string) => number[]} encode
 * @param {{ tool: string, args: string, request: string, steps: string[] }} input
 * @param {number} limit
 * @returns {{ ids: number[], complete: boolean, cut: boolean }}
 */
export function fit(encode, input, limit) {
  const all = encode(render(input, input.steps))
  if (all.length <= limit) return { ids: all, complete: true, cut: false }

  // The call matters most, then the request, so the longer of the two shrinks until both fit without history.
  let head = input
  let ids = encode(render(head, []))
  for (let a = input.args.length, r = input.request.length; ids.length > limit;) {
    if (a >= r) a = Math.floor(a * 0.7)
    else r = Math.floor(r * 0.7)
    if (a + r < 16) throw Error('The model window is too small')
    head = { ...input, args: ends(input.args, a), request: ends(input.request, r) }
    ids = encode(render(head, []))
  }
  const cut = head.args !== input.args

  // An estimate that is a little too high, corrected below. Numbering a step takes about four tokens.
  let left = limit - ids.length + encode(NO_HISTORY).length
  let from = input.steps.length
  while (from > 0 && (left -= encode(input.steps[from - 1]).length + 4) >= 0) from--
  for (; from < input.steps.length; from++) {
    const some = encode(render(head, input.steps.slice(from)))
    if (some.length <= limit) return { ids: some, complete: false, cut }
  }
  return { ids, complete: false, cut }
}
