// The published model has five position tables for 512 tokens, and refuses longer input. They hold formulas, not
// learned values, so this rebuilds them for more tokens. The weights stay as they are.
// It throws unless the formulas reproduce the tables that the model came with.

const TOLERANCE = 5e-5
const OLD = 512
const ROPE_WIDTH = 64

function varint(bytes, at) {
  let value = 0
  let scale = 1
  let byte
  do {
    byte = bytes[at++]
    value += (byte & 127) * scale
    scale *= 128
  } while (byte & 128)
  return [value, at]
}

/** The fields of one protobuf message, which is what an ONNX file is. */
function* fields(bytes, at, end) {
  while (at < end) {
    const start = at
    let key
    let value
    ;[key, at] = varint(bytes, at)
    const id = key >> 3
    const wire = key & 7
    if (wire === 0) {
      ;[value, at] = varint(bytes, at)
      yield { id, value, start, end: at }
    } else if (wire === 2) {
      ;[value, at] = varint(bytes, at)
      yield { id, from: at, to: at + value, start, end: at + value }
      at += value
    } else if (wire === 1 || wire === 5) {
      at += wire === 1 ? 8 : 4
      yield { id, start, end: at }
    } else throw Error('Unexpected model format')
  }
}

function number(value) {
  const out = []
  do {
    out.push((value % 128) | (value > 127 ? 128 : 0))
    value = Math.floor(value / 128)
  } while (value)
  return Uint8Array.from(out)
}
const size = parts => parts.reduce((sum, part) => sum + part.length, 0)
const field = (id, ...parts) => [number(id * 8 + 2), number(size(parts)), ...parts]

/** Rotary position embedding, rounded to 32 bits at each step like the export did. */
function rope(length, theta, wave) {
  const out = new Float32Array(length * ROPE_WIDTH)
  const half = ROPE_WIDTH / 2
  for (let i = 0; i < length; i++) {
    for (let j = 0; j < half; j++) {
      const angle = Math.fround(i * Math.fround(1 / Math.fround(theta ** (j / half))))
      out[i * ROPE_WIDTH + j] = out[i * ROPE_WIDTH + j + half] = wave(angle)
    }
  }
  return out
}

/** Which tokens a local attention layer sees: those at most 64 away. */
function mask(length) {
  const out = new Float32Array(length * length).fill(-10000)
  for (let i = 0; i < length; i++) out.fill(0, i * length + Math.max(0, i - 64), i * length + Math.min(length, i + 65))
  return out
}

const ROPES = [10000, 2560000].flatMap(theta => [Math.cos, Math.sin].map(wave => length => rope(length, theta, wave)))

function difference(a, b) {
  let most = 0
  for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]))
  return most
}

/** @param {Uint8Array} model @param {number} length @returns {Uint8Array} */
export function extend(model, length) {
  const graph = [...fields(model, 0, model.length)].find(({ id }) => id === 7)
  const tables = []
  for (const tensor of fields(model, graph.from, graph.to)) {
    if (tensor.id !== 5) continue
    const dims = []
    let name
    let raw
    let type
    for (const part of fields(model, tensor.from, tensor.to)) {
      if (part.id === 1 && part.value !== undefined) dims.push(part.value)
      else if (part.id === 1) for (let at = part.from, value; at < part.to;) { [value, at] = varint(model, at); dims.push(value) }
      if (part.id === 2) type = part.value
      if (part.id === 8) name = model.slice(part.from, part.to)
      if (part.id === 9) raw = part
    }
    if (dims[0] !== OLD) continue
    const old = raw && new Float32Array(model.slice(raw.from, raw.to).buffer)
    const make = type === 1 && dims.length === 2 && old?.length === OLD * dims[1]
      && (dims[1] === OLD ? [mask] : dims[1] === ROPE_WIDTH ? ROPES : []).find(make => difference(make(OLD), old) < TOLERANCE)
    if (!make) throw Error('A position table does not follow a known formula')
    const width = dims[1] === OLD ? length : ROPE_WIDTH
    const table = make(length)
    // What the model came with keeps its exact values.
    for (let i = 0; i < OLD; i++) table.set(old.subarray(i * dims[1], (i + 1) * dims[1]), i * width)
    tables.push({
      ...tensor,
      parts: field(5, number(8), number(length), number(8), number(width), number(16), number(1), ...field(8, name), ...field(9, new Uint8Array(table.buffer))),
    })
  }
  if (tables.length !== 5) throw Error(`Expected five position tables, found ${tables.length}`)
  const body = []
  let at = graph.from
  for (const { start, end, parts } of tables) {
    body.push(model.subarray(at, start), ...parts)
    at = end
  }
  body.push(model.subarray(at, graph.to))
  const all = [model.subarray(0, graph.start), ...field(7, ...body), model.subarray(graph.end)]
  const out = new Uint8Array(size(all))
  let offset = 0
  for (const part of all) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}
