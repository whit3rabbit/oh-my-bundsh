/**
 * OpenAI's Responses API and local servers accept nearly all of JSON Schema. So these two keep the schema and change
 * only what is known to fail. A schema that needs no change is returned as it is.
 */
import { anything, branchesOf, describe, isJavaScriptOnly, isObjectNode, isSchema, mergeObject, rootObject, type Schema, typesOf } from './schema.ts'

const MAPS = ['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas']
const LISTS = ['anyOf', 'oneOf', 'allOf', 'prefixItems']
const VALUES = ['items', 'additionalItems', 'additionalProperties', 'propertyNames', 'unevaluatedItems', 'unevaluatedProperties']
/** To accept more inside of these is to accept less as a whole. One that would change is dropped instead. */
const INVERTED = ['not', 'if', 'contains']
/** What llama.cpp can build a grammar from. For a schema with none of these it fails, or allows only an object. */
const SHAPES = ['type', '$ref', 'anyOf', 'oneOf', 'allOf', 'const', 'enum', 'properties', 'additionalProperties', 'items', 'prefixItems', 'pattern', 'format']

const hasShape = (node: Schema): boolean => SHAPES.some(key => Object.hasOwn(node, key))

export function repair(schema: Schema, dialect: 'openai' | 'local'): Schema {
  const local = dialect === 'local'
  // OpenAI refuses these at the root, and older llama.cpp ignores the properties beside them.
  const plain = schema.type === 'object' && !['$ref', 'anyOf', 'oneOf', 'allOf', ...local ? [] : ['enum', 'const', 'not']].some(key => Object.hasOwn(schema, key))
  if (plain) return rewrite(schema) as Schema
  const { enum: _enum, const: _const, not: _not, ...root } = rootObject(schema)[0]
  return rewrite(root) as Schema

  /** @param alone - whether this describes a whole value. A part of a description, such as `{ required: ['a'] }` in `allOf`, needs no shape. */
  function rewrite(value: unknown, alone = true): unknown {
    if (local && (typeof value === 'boolean' || (alone && isSchema(value) && !hasShape(value)))) {
      return { ...isSchema(value) ? value : {}, anyOf: anything }
    }
    if (!isSchema(value)) return value
    const node = local && splitsRequirements(value) ? mergeObject(value, schema, new Set())[0] : value
    const next: Schema = { ...node }
    for (const key of MAPS) if (isSchema(node[key])) next[key] = mapValues(node[key], child => rewrite(child, key !== 'dependentSchemas'))
    for (const key of LISTS) if (Array.isArray(node[key])) next[key] = mapList(node[key], key !== 'allOf')
    for (const key of VALUES) {
      if (Array.isArray(node[key])) next[key] = mapList(node[key])
      // Here a boolean says whether more is allowed, which every server understands.
      else if (key === 'items' || typeof node[key] !== 'boolean') next[key] = rewrite(node[key])
      if (next[key] === undefined) delete next[key]
    }
    for (const key of INVERTED) {
      if (node[key] === undefined || rewrite(node[key], false) === node[key]) continue
      for (const dropped of key === 'if' ? ['if', 'then', 'else'] : key === 'contains' ? ['contains', 'minContains', 'maxContains'] : [key]) delete next[dropped]
    }
    for (const key of ['then', 'else']) if (next[key] !== undefined) next[key] = rewrite(next[key], false)
    if (Array.isArray(node.oneOf)) {
      next.anyOf = branchesOf(next)
      delete next.oneOf
    }
    if (typeof node.pattern === 'string' && isRefused(node.pattern)) {
      delete next.pattern
      Object.assign(next, describe(node, [['pattern', node.pattern]]))
      if (local && !hasShape(next)) next.type = 'string'
    }
    if (!local) repairForOpenAI(node, next)
    return Object.keys(next).length === Object.keys(value).length && Object.keys(next).every(key => next[key] === value[key]) ? value : next
  }

  function mapList(list: unknown[], alone = true): unknown[] {
    const changed = list.map(value => rewrite(value, alone))
    return changed.some((value, index) => value !== list[index]) ? changed : list
  }

  function repairForOpenAI(node: Schema, next: Schema): void {
    const types = typesOf(node)
    if (types.includes('object') && !isSchema(node.properties)) next.properties = {}
    if (types.includes('array') && node.items === undefined) next.items = {}
    if (isSchema(next.patternProperties)) {
      const patterns = Object.entries(next.patternProperties)
      const kept = patterns.filter(([pattern]) => !isRefused(pattern))
      if (kept.length < patterns.length) {
        next.patternProperties = Object.fromEntries(kept)
        // It would forbid the names that the dropped pattern allows.
        delete next.additionalProperties
      }
    }
  }

  function isRefused(pattern: string): boolean {
    // Older llama.cpp only takes patterns for the whole string.
    return isJavaScriptOnly(pattern) || (local && !/^\^[^]*\$$/u.test(pattern))
  }
}

/** Whether alternatives only add to the object they are in, as in "a or b is required". Older llama.cpp then forgets the object. */
function splitsRequirements(node: Schema): boolean {
  const branches = branchesOf(node)
  return branches.length > 0 && isObjectNode(node) && (isSchema(node.properties) || branches.some(branch => isSchema(branch) && !hasShape(branch)))
}

function mapValues(map: Schema, change: (value: unknown) => unknown): Schema {
  const entries = Object.entries(map).map(([name, value]) => [name, change(value)] as const)
  return entries.some(([name, value]) => value !== map[name]) ? Object.fromEntries(entries) : map
}
