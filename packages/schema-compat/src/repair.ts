/**
 * OpenAI's Responses API and local servers accept nearly all of JSON Schema. So these two keep the schema and change
 * only what is known to fail. A schema that needs no change is returned as it is.
 */
import { anything, branchesOf, describe, isJavaScriptOnly, isObjectNode, isSchema, lookup, mergeObject, rootObject, type Schema, typesOf } from './schema.ts'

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
  // Compute which local definitions change under rewrite (including transitively through nested $refs)
  // so inverted keywords referencing a widened definition are dropped.
  let changedDefs: ReadonlySet<string> = new Set()
  changedDefs = findChangedDefs(schema, rewriteNode)
  // OpenAI refuses these at the root, and older llama.cpp ignores the properties beside them.
  const plain = schema.type === 'object' && !['$ref', 'anyOf', 'oneOf', 'allOf', ...local ? [] : ['enum', 'const', 'not']].some(key => Object.hasOwn(schema, key))
  if (plain) return mendRefs(rewrite(schema) as Schema)
  const { enum: _enum, const: _const, not: _not, ...root } = rootObject(schema)[0]
  return mendRefs(rewrite(root) as Schema)

  function rewriteNode(value: unknown, alone = true): unknown {
    return rewrite(value, alone)
  }

  /** A reference can point into an alternative that was moved or merged away. What it named then goes to `$defs`. */
  function mendRefs(sent: Schema): Schema {
    const defs: Schema = isSchema(sent.$defs) ? { ...sent.$defs } : {}
    const moved = new Map<string, string>()
    const mend = (value: unknown): unknown => {
      if (Array.isArray(value)) {
        const list = value.map(mend)
        return list.some((item, index) => item !== value[index]) ? list : value
      }
      if (!isSchema(value)) return value
      const next = mapValues(value, mend)
      const ref = value.$ref
      if (typeof ref !== 'string' || lookup(sent, ref) !== undefined) return next
      const target = lookup(schema, ref)
      if (target === undefined) return next
      let name = moved.get(ref)
      if (name === undefined) {
        let number = moved.size + 1
        while (Object.hasOwn(defs, `moved${number}`)) number += 1
        name = `moved${number}`
        // Known before its content is read, which may refer to itself.
        moved.set(ref, name)
        defs[name] = {}
        defs[name] = mend(rewrite(target))
      }
      return { ...next, $ref: `#/$defs/${name}` }
    }
    const mended = mend(sent) as Schema
    if (moved.size === 0) return sent
    const added = Object.fromEntries([...moved.values()].map(name => [name, defs[name]]))
    return { ...mended, $defs: { ...isSchema(mended.$defs) ? mended.$defs : {}, ...added } }
  }

  /** @param alone - whether this describes a whole value. A part of a description, such as `{ required: ['a'] }` in `allOf`, needs no shape. */
  function rewrite(value: unknown, alone = true): unknown {
    if (local && typeof value === 'boolean') return { anyOf: anything }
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
      if (node[key] === undefined || (rewrite(node[key], false) === node[key] && !referencesChangedDef(node[key], changedDefs))) continue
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
    }
    if (isSchema(next.patternProperties)) {
      const patterns = Object.entries(next.patternProperties)
      const kept = patterns.filter(([pattern]) => !isRefused(pattern))
      if (kept.length < patterns.length) {
        if (kept.length === 0) delete next.patternProperties
        else next.patternProperties = Object.fromEntries(kept)
        // They would forbid the names that the dropped pattern allows.
        delete next.additionalProperties
        delete next.unevaluatedProperties
      }
    }
    if (!local) repairForOpenAI(node, next)
    if (local && alone && !hasShape(next)) next.anyOf = anything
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
  }

  function isRefused(pattern: string): boolean {
    // Older llama.cpp only takes patterns for the whole string.
    return isJavaScriptOnly(pattern) || (local && !/^\^[^]*\$$/u.test(pattern))
  }
}

function escapePointer(segment: string): string {
  return encodeURIComponent(segment.replaceAll('~', '~0').replaceAll('/', '~1'))
}

function collectRefs(value: unknown, out: Set<string>, seen = new Set<object>()): void {
  if (typeof value !== 'object' || value === null || seen.has(value)) return
  seen.add(value)
  if (Array.isArray(value)) {
    for (const item of value) collectRefs(item, out, seen)
    return
  }
  const node = value as Schema
  if (typeof node.$ref === 'string' && node.$ref.startsWith('#/')) out.add(node.$ref)
  for (const child of Object.values(node)) collectRefs(child, out, seen)
}

function findChangedDefs(root: Schema, rewrite: (value: unknown, alone?: boolean) => unknown): Set<string> {
  const defs = new Map<string, Schema>()
  const changed = new Set<string>()
  const edges = new Map<string, Set<string>>()
  const visitContainer = (container: unknown, prefix: string): void => {
    if (!isSchema(container)) return
    for (const [name, def] of Object.entries(container)) {
      if (!isSchema(def)) continue
      const pointer = `#/${prefix}/${escapePointer(name)}`
      defs.set(pointer, def)
      const refs = new Set<string>()
      collectRefs(def, refs)
      edges.set(pointer, refs)
      if (isSchema(def.$defs)) visitContainer(def.$defs, `${prefix}/${escapePointer(name)}/$defs`)
      if (isSchema(def.definitions)) visitContainer(def.definitions, `${prefix}/${escapePointer(name)}/definitions`)
    }
  }
  visitContainer(root.$defs, '$defs')
  visitContainer(root.definitions, 'definitions')
  // A reference may name any other place too, such as `#/properties/a`.
  const named = new Set<string>()
  collectRefs(root, named)
  for (const ref of named) {
    const target = defs.has(ref) ? undefined : lookup(root, ref)
    if (!isSchema(target)) continue
    defs.set(ref, target)
    const refs = new Set<string>()
    collectRefs(target, refs)
    edges.set(ref, refs)
  }
  if (defs.size === 0) return changed
  for (const [pointer, def] of defs) {
    if (rewrite(def, true) !== def) changed.add(pointer)
  }
  if (changed.size === 0) return changed
  // Propagate backwards: any def that references a changed def is also changed.
  let grew = true
  while (grew) {
    grew = false
    for (const [pointer, refs] of edges) {
      if (changed.has(pointer)) continue
      for (const ref of refs) {
        if (changed.has(ref)) {
          changed.add(pointer)
          grew = true
          break
        }
      }
    }
  }
  return changed
}

function referencesChangedDef(value: unknown, changedDefs: ReadonlySet<string>): boolean {
  if (changedDefs.size === 0) return false
  const refs = new Set<string>()
  collectRefs(value, refs)
  for (const ref of refs) if (changedDefs.has(ref)) return true
  return false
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
