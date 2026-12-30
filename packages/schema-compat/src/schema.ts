/** Reading and merging JSON Schema, shared by all dialects. Nothing here edits its input, which can be frozen. */

export type Schema = Record<string, unknown>

export const isSchema = (value: unknown): value is Schema => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The `$ref`s that were followed to get to a node. Following one of them again would never end. */
export type Followed = ReadonlySet<string>

/** The node that a local `$ref` such as `#/$defs/User` names. */
export function lookup(root: Schema, ref: string): unknown {
  if (ref !== '#' && !ref.startsWith('#/')) return undefined
  let node: unknown = root
  for (const part of ref.split('/').slice(1)) {
    let decoded: string
    try {
      decoded = decodeURIComponent(part)
    } catch {
      return undefined
    }
    const key = decoded.replaceAll('~1', '/').replaceAll('~0', '~')
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, key)) return undefined
    node = (node as Schema)[key]
  }
  return node
}

/** Keywords that mean something only together. Taking them from two schemas would make a rule that neither has. */
const UNITS = [['if', 'then', 'else'], ['contains', 'minContains', 'maxContains']] as const

/** One schema for "`a` and `b`". Where both set a keyword, `b`'s is dropped, which accepts more. */
function both(a: Schema, b: Schema): Schema {
  const merged: Schema = { ...a, ...b, ...a }
  for (const unit of UNITS) {
    const owner = Object.hasOwn(a, unit[0]) ? a : b
    for (const key of unit) if (!Object.hasOwn(owner, key)) delete merged[key]
      else merged[key] = owner[key]
  }
  if (isSchema(a.properties) && isSchema(b.properties)) merged.properties = { ...a.properties, ...b.properties, ...a.properties }
  if (Array.isArray(a.required) && Array.isArray(b.required)) merged.required = [...new Set([...a.required, ...b.required])]
  return merged
}

/** The node without `$ref` and `allOf`: what they add is merged into it. A cycle and an unknown reference add nothing. */
export function flatten(schema: unknown, root: Schema, followed: Followed, budget = { left: 5000 }): [Schema, Followed] {
  if (!isSchema(schema) || budget.left <= 0) return [{}, followed]
  budget.left -= 1
  const { $ref, allOf, ...own } = schema
  let node: Schema = own
  let mergedFollowed = new Set(followed)
  const add = (part: unknown, seen: Followed): void => {
    const [more, further] = flatten(part, root, seen, budget)
    node = both(node, more)
    for (const ref of further) mergedFollowed.add(ref)
  }
  if (typeof $ref === 'string' && !followed.has($ref)) add(lookup(root, $ref), new Set([...followed, $ref]))
  if (Array.isArray(allOf)) for (const part of allOf) add(part, followed)
  return [node, mergedFollowed]
}

/** The branches of `anyOf` and `oneOf`. "Exactly one" becomes "at least one", which accepts more. */
export const branchesOf = ({ anyOf, oneOf }: Schema): unknown[] => [...Array.isArray(anyOf) ? anyOf : [], ...Array.isArray(oneOf) ? oneOf : []]

export const typesOf = ({ type }: Schema): string[] => (Array.isArray(type) ? type : [type]).filter(entry => typeof entry === 'string')

/** Whether a node describes an object, even if it does not say so. */
export function isObjectNode(node: Schema): boolean {
  if (node.type !== undefined) return node.type === 'object'
  return ['properties', 'required', 'additionalProperties', 'patternProperties'].some(key => Object.hasOwn(node, key))
}

/**
 * One object schema for a flattened node with alternatives. It has the properties of all of them, and requires only
 * what each of them requires. A property that only some alternatives describe keeps that description, although the
 * others would accept anything there: without it the model would not know what to send.
 */
export function mergeObject(node: Schema, root: Schema, followed: Followed, budget = { left: 5000 }): [Schema, Followed] {
  const { anyOf: _any, oneOf: _one, ...merged } = node
  const options: Schema[] = []
  const mergedFollowed = new Set(followed)
  let truncated = false
  for (const branch of branchesOf(node)) {
    if (budget.left <= 0) {
      truncated = true
      break
    }
    const [flat, seen] = flatten(branch, root, followed, budget)
    if (flat.type !== undefined && !typesOf(flat).includes('object')) continue
    const [option, further] = mergeObject(flat, root, seen, budget)
    options.push(option)
    for (const ref of further) mergedFollowed.add(ref)
  }
  if (options.length === 0) return [merged, mergedFollowed]
  const own = isSchema(merged.properties) ? merged.properties : {}
  const found = new Map<string, unknown[]>()
  for (const { properties } of options) {
    for (const [name, schema] of Object.entries(isSchema(properties) ? properties : {})) {
      if (Object.hasOwn(own, name)) continue
      const known = found.get(name) ?? []
      if (!known.some(other => JSON.stringify(other) === JSON.stringify(schema))) found.set(name, [...known, schema])
    }
  }
  merged.properties = { ...own, ...Object.fromEntries([...found].map(([name, schemas]) => [name, schemas.length === 1 ? schemas[0] : { anyOf: schemas }])) }
  if (!truncated) {
    const requiredBy = options.map(({ required }) => Array.isArray(required) ? required : [])
    const required = new Set([...Array.isArray(merged.required) ? merged.required : [], ...requiredBy[0]?.filter(name => requiredBy.every(names => names.includes(name))) ?? []])
    if (required.size > 0) merged.required = [...required]
    if (merged.additionalProperties === undefined && options.every(option => option.additionalProperties === false && option.patternProperties === undefined)) merged.additionalProperties = false
  }
  return [merged, mergedFollowed]
}

/** The arguments of a tool are always an object, and most endpoints refuse a schema whose root says anything else. */
export function rootObject(schema: Schema): [Schema, Followed] {
  const [node, followed] = flatten(schema, schema, new Set())
  const [merged, further] = mergeObject(node, schema, followed)
  return [{ ...merged, type: 'object', properties: isSchema(merged.properties) ? merged.properties : {} }, further]
}

/** The node's description, with `limits` that the sent schema cannot hold, so that the model still knows them. */
export function describe({ description }: Schema, limits: readonly (readonly [string, unknown])[]): { description?: string } {
  const text = typeof description === 'string' ? description : ''
  if (limits.length === 0) return text ? { description: text } : {}
  const list = `{${limits.map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join(', ')}}`
  return { description: text ? `${text}\n\n${list}` : list }
}

/** Any JSON value, spelled out for endpoints that refuse a schema without a type. */
export const anything: readonly Schema[] = Object.freeze(['string', 'number', 'boolean', 'object', 'array', 'null'].map(type => Object.freeze({ type })))

/** Whether a pattern has a lookaround, or a `[` inside a character class, which JavaScript allows and others do not. */
export function isJavaScriptOnly(pattern: string): boolean {
  let inClass = false
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index]
    if (char === '\\') index++
    else if (inClass) {
      if (char === '[') return true
      if (char === ']') inClass = false
    } else if (char === '[') inClass = true
    else if (char === '(' && /^\?(?:<?[=!])/u.test(pattern.slice(index + 1, index + 4))) return true
  }
  return false
}
