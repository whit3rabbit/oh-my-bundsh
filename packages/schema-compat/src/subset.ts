/**
 * Kimi and Gemini accept a small subset of JSON Schema and refuse the request for anything else. So these two are
 * written from scratch with only the keywords in the subset, instead of removing the ones known to fail.
 */
import { anything, branchesOf, describe, flatten, type Followed, isObjectNode, isSchema, mergeObject, rootObject, type Schema, typesOf } from './schema.ts'

/** Limits that move into the description. */
const LIMITS = ['pattern', 'format', 'minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
  'minItems', 'maxItems', 'uniqueItems', 'minProperties', 'maxProperties', 'prefixItems', 'patternProperties', 'examples']

/** References are written out, so a small schema can become huge. Past this many nodes, the rest accepts anything. */
const MAX_NODES = 5000

const typeOf = (value: unknown): string => value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value

export function toSubset(schema: Schema, dialect: 'kimi' | 'gemini'): Schema {
  const gemini = dialect === 'gemini'
  let nodes = 0
  const [root, followed] = rootObject(schema)
  const sent = typed('object', root, followed, notes(root))
  return { ...sent, properties: sent.properties ?? {} }

  function open(node: Schema = {}): Schema {
    return { ...gemini ? {} : { anyOf: anything }, ...notes(node) }
  }

  function isOpen(node: Schema): boolean {
    return gemini ? !['type', 'anyOf', 'enum', 'nullable'].some(key => Object.hasOwn(node, key)) : node.anyOf === anything
  }

  /** What a node says about itself besides its shape. */
  function notes(node: Schema): Schema {
    return { ...gemini && typeof node.title === 'string' ? { title: node.title } : {}, ...node.default === undefined ? {} : { default: node.default }, ...describeNode(node) }
  }

  function describeNode(node: Schema): { description?: string } {
    const limits = LIMITS.filter(key => node[key] !== undefined).map(key => [key, node[key]] as const)
    // The older form of `prefixItems`.
    if (Array.isArray(node.items)) limits.push(['prefixItems', node.items])
    // What a map holds. Gemini cannot say it.
    if (gemini && isSchema(node.additionalProperties)) limits.push(['additionalProperties', node.additionalProperties])
    const values = literals(node)
    if (values?.some(value => value !== null && !isEnumValue(value))) limits.push(['enum', values])
    return describe(node, limits)
  }

  function isEnumValue(value: unknown): boolean {
    return typeof value === 'string' || (!gemini && typeof value === 'number')
  }

  function literals(node: Schema): unknown[] | undefined {
    if (Object.hasOwn(node, 'const')) return [node.const]
    return Array.isArray(node.enum) ? node.enum : undefined
  }

  /** The values of a branch that says nothing else, such as `{ const: 'a' }` or `{ type: 'null' }`. */
  function onlyLiterals(branch: unknown, seen: Followed): unknown[] | undefined {
    const [node] = flatten(branch, schema, seen)
    if (Object.keys(node).some(key => !['type', 'const', 'enum', 'title'].includes(key))) return undefined
    return literals(node) ?? (node.type === 'null' ? [null] : undefined)
  }

  function rewrite(value: unknown, before: Followed): Schema {
    if (++nodes > MAX_NODES) return open()
    let [node, seen] = flatten(value, schema, before)
    if (isObjectNode(node)) [node, seen] = mergeObject(node, schema, seen)
    const branches = branchesOf(node)
    // Beside a type, alternatives only limit it further, and neither endpoint allows both.
    if (branches.length > 0 && node.type === undefined) {
      const values = branches.map(branch => onlyLiterals(branch, seen))
      if (values.includes(undefined)) return union(node, branches.map(branch => rewrite(branch, seen)))
      const { anyOf: _any, oneOf: _one, const: _const, ...rest } = node
      node = { ...rest, enum: [...new Set(values.flat())] }
    }
    const values = literals(node)
    let types = typesOf(node)
    if (types.length === 0) {
      if (values) types = [...new Set(values.map(typeOf))]
      else if (isObjectNode(node)) types = ['object']
      else if (node.items !== undefined || node.prefixItems !== undefined) types = ['array']
    } else if (node.nullable === true && !types.includes('null')) types.push('null')
    // A type that no listed value has cannot occur (except OpenAPI nullable: true).
    if (values && types.length > 1) {
      types = types.filter(type => (type === 'null' && node.nullable === true)
        || values.some(item => type === 'integer' ? typeof item === 'number' && Number.isInteger(item) : typeOf(item) === type))
    }
    if (types.length === 0) return open(node)
    if (types.length === 1) return typed(types[0] as string, node, seen, notes(node))
    return union(node, types.map(type => typed(type, node, seen, {})))
  }

  function union(node: Schema, branches: Schema[]): Schema {
    if (branches.some(isOpen)) return open(node)
    const options = new Map<string, Schema>()
    let nullable = false
    for (const branch of branches.flatMap(branch => Object.keys(branch).join() === 'anyOf' ? branch.anyOf as Schema[] : [branch])) {
      if (gemini && branch.nullable === true) nullable = true
      const { nullable: _nullable, ...option } = branch
      if (['type', 'anyOf', 'enum'].some(key => Object.hasOwn(option, key))) options.set(JSON.stringify(option), option)
    }
    const list = [...options.values()]
    return { ...list.length === 1 ? list[0] : list.length === 0 ? {} : { anyOf: list }, ...nullable ? { nullable } : {}, ...notes(node) }
  }

  function typed(type: string, node: Schema, seen: Followed, about: Schema): Schema {
    if (type === 'null' && gemini) return { nullable: true, ...about }
    const sent: Schema = { type, ...about }
    const values = literals(node)?.filter(value => type === 'integer' ? typeof value === 'number' && Number.isInteger(value) : typeOf(value) === type)
    if (values && values.length > 0 && values.every(isEnumValue)) sent.enum = values
    if (type === 'object') {
      const properties = Object.entries(isSchema(node.properties) ? node.properties : {})
      if (gemini || properties.length > 0) sent.properties = Object.fromEntries(properties.map(([name, value]) => [name, rewrite(value, seen)]))
      const required = Array.isArray(node.required) ? node.required.filter(name => properties.some(([known]) => known === name)) : []
      if (required.length > 0) sent.required = required
      // Without the patterns, `false` would forbid the names that they allow.
      if (!gemini && node.additionalProperties !== undefined && node.patternProperties === undefined) {
        sent.additionalProperties = isSchema(node.additionalProperties) ? rewrite(node.additionalProperties, seen) : node.additionalProperties
      }
    }
    if (type === 'array') {
      if (node.items !== undefined && !Array.isArray(node.items) && node.prefixItems === undefined) sent.items = rewrite(node.items, seen)
      else if (gemini) sent.items = {}
    }
    return sent
  }
}
