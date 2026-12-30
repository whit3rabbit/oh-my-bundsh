import { describe, expect, test } from 'bun:test'
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { adapt, type Dialect, dialectFor } from '../packages/schema-compat/src/dialects.ts'
import type { Schema } from '../packages/schema-compat/src/schema.ts'
import { bundsh, freshEnv, launch, temp } from './helpers.ts'

const object = (properties: Schema, more: Schema = {}): Schema => ({ type: 'object', properties, ...more })
const anything = { anyOf: ['string', 'number', 'boolean', 'object', 'array', 'null'].map(type => ({ type })) }

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) Object.values(Object.freeze(value)).forEach(freeze)
  return value
}

/** Adapt a schema with one property `x`, frozen as the engine's are, and return what `x` became. */
function property(dialect: Dialect, x: unknown, more: Schema = {}): unknown {
  const schema = freeze(object({ x }, more))
  const sent = adapt(schema, dialect)
  // A different result for the same tool would miss the provider's prompt cache.
  expect(JSON.stringify(adapt(schema, dialect))).toBe(JSON.stringify(sent))
  return (sent.properties as Schema).x
}

test('an endpoint gets the rules it needs, and an unknown one gets none', () => {
  const request = { provider: 'p', model: 'm', api: 'openai-completions', baseURL: 'https://api.example.com/v1' }
  expect(dialectFor(request)).toBeUndefined()
  for (const model of ['kimi-k3', 'moonshotai/Kimi-K2', 'moonshot-v1']) expect(dialectFor({ ...request, model })).toBe('kimi')
  expect(dialectFor({ ...request, model: 'google/gemini-3-pro' })).toBe('gemini')
  for (const api of ['google-generative-ai', 'google-vertex']) expect(dialectFor({ ...request, api })).toBe('gemini')
  for (const api of ['openai-responses', 'openai-codex-responses', 'azure-openai-responses']) expect(dialectFor({ ...request, api })).toBe('openai')
  for (const host of ['localhost:11434', '127.0.0.1:8080', '[::1]:1234']) expect(dialectFor({ ...request, baseURL: `http://${host}/v1` })).toBe('local')
  for (const host of ['localhost.example.com', '192.168.1.5:11434', '127.example.com']) expect(dialectFor({ ...request, baseURL: `http://${host}/v1` })).toBeUndefined()
  // The user's choice wins, except where a change would break the conversation.
  expect(dialectFor(request, { p: 'kimi' })).toBe('kimi')
  expect(dialectFor({ ...request, model: 'kimi-k3' }, { p: 'none' })).toBeUndefined()
  expect(dialectFor({ ...request, model: 'kimi-k3', api: 'anthropic-messages' }, { p: 'kimi' })).toBeUndefined()
})

const string = { type: 'string' }
const tree = { type: 'object', properties: { value: string, next: { $ref: '#/$defs/tree' } } }
const cases: [name: string, x: unknown, sent: Partial<Record<Dialect, unknown>>][] = [
  ['oneOf', { oneOf: [string, { type: 'array', items: string }] }, {
    kimi: { anyOf: [string, { type: 'array', items: string }] },
    gemini: { anyOf: [string, { type: 'array', items: string }] },
    openai: { anyOf: [string, { type: 'array', items: string }] },
    local: { anyOf: [string, { type: 'array', items: string }] },
  }],
  ['const', { const: 'a' }, { kimi: { type: 'string', enum: ['a'] }, gemini: { type: 'string', enum: ['a'] }, openai: { const: 'a' } }],
  ['one of some values', { anyOf: [{ const: 'a' }, { const: 'b' }] }, { kimi: { type: 'string', enum: ['a', 'b'] }, gemini: { type: 'string', enum: ['a', 'b'] } }],
  ['a described value', { anyOf: [{ const: 'a', description: 'A' }, { const: 'b' }] }, {
    kimi: { anyOf: [{ type: 'string', enum: ['a'], description: 'A' }, { type: 'string', enum: ['b'] }] },
  }],
  ['numbers in enum', { enum: [1, 2] }, { kimi: { type: 'number', enum: [1, 2] }, gemini: { type: 'number', description: '{enum: [1,2]}' } }],
  ['a type array', { type: ['string', 'null'], description: 'A' }, {
    kimi: { anyOf: [string, { type: 'null' }], description: 'A' },
    gemini: { type: 'string', nullable: true, description: 'A' },
    openai: { type: ['string', 'null'], description: 'A' },
  }],
  ['a type array with keywords of one type', { type: ['string', 'array'], items: string, default: 'a' }, {
    kimi: { anyOf: [string, { type: 'array', items: string }], default: 'a' },
    gemini: { anyOf: [string, { type: 'array', items: string }], default: 'a' },
  }],
  ['a nullable enum', { type: ['string', 'null'], enum: ['a', null] }, { gemini: { type: 'string', enum: ['a'], nullable: true } }],
  ['true', true, { kimi: anything, gemini: {}, openai: true, local: anything }],
  ['an empty schema', {}, { kimi: anything, gemini: {}, openai: {}, local: anything }],
  ['a missing type', { description: 'A' }, { kimi: { ...anything, description: 'A' }, gemini: { description: 'A' }, local: { ...anything, description: 'A' } }],
  ['a missing type, from the other keywords', { items: string }, { kimi: { type: 'array', items: string }, gemini: { type: 'array', items: string }, local: { items: string } }],
  ['limits', { type: 'integer', description: 'Count', minimum: 1, maximum: 5 }, {
    kimi: { type: 'integer', description: 'Count\n\n{minimum: 1, maximum: 5}' },
    gemini: { type: 'integer', description: 'Count\n\n{minimum: 1, maximum: 5}' },
    openai: { type: 'integer', description: 'Count', minimum: 1, maximum: 5 },
  }],
  ['uniqueItems', { type: 'array', items: string, uniqueItems: true }, { kimi: { type: 'array', items: string, description: '{uniqueItems: true}' } }],
  ['a lookahead', { type: 'string', pattern: '^(?!-).*$' }, {
    openai: { type: 'string', description: '{pattern: "^(?!-).*$"}' },
    local: { type: 'string', description: '{pattern: "^(?!-).*$"}' },
  }],
  ['a pattern for a part of the string', { type: 'string', pattern: '^a' }, { openai: { type: 'string', pattern: '^a' }, local: { type: 'string', description: '{pattern: "^a"}' } }],
  ['a whole pattern', { type: 'string', pattern: '^[a-z]+$' }, { openai: { type: 'string', pattern: '^[a-z]+$' }, local: { type: 'string', pattern: '^[a-z]+$' } }],
  ['an object without properties', { type: 'object' }, { kimi: { type: 'object' }, gemini: object({}), openai: object({}), local: { type: 'object' } }],
  ['an array without items', { type: 'array' }, { gemini: { type: 'array', items: {} }, openai: { type: 'array', items: {} } }],
  ['a map', { type: 'object', additionalProperties: string }, {
    kimi: { type: 'object', additionalProperties: string },
    gemini: object({}, { description: '{additionalProperties: {"type":"string"}}' }),
  }],
  ['allOf with a condition', { type: 'object', properties: { a: string }, allOf: [{ if: { properties: { a: { const: 'b' } } }, then: { required: ['c'] } }] }, {
    kimi: object({ a: string }), gemini: object({ a: string }),
  }],
  ['a choice of required properties', object({ a: string, b: string }, { anyOf: [{ required: ['a'] }, { required: ['b'] }] }), {
    kimi: object({ a: string, b: string }), gemini: object({ a: string, b: string }), local: object({ a: string, b: string }),
  }],
  ['not, whose content would have to change', { type: 'string', not: { oneOf: [{ const: 'a' }] } }, { kimi: string, gemini: string, openai: string, local: string }],
  ['properties named like keywords', object({ const: string, pattern: string, oneOf: string }, { required: ['pattern'] }), Object.fromEntries(
    (['kimi', 'gemini', 'openai', 'local'] as const).map(dialect => [dialect, object({ const: string, pattern: string, oneOf: string }, { required: ['pattern'] })]))],
]

describe.each(['kimi', 'gemini', 'openai', 'local'] as const)('%s', (dialect) => {
  test.each(cases.filter(([,, sent]) => dialect in sent))('%s', (_name, x, sent) => {
    expect(property(dialect, x)).toEqual(sent[dialect])
  })

  test('the root is an object with the properties of every alternative', () => {
    const schema = freeze({ $defs: { b: object({ kind: { const: 'b' }, b: string }, { required: ['kind', 'b'] }) }, oneOf: [object({ kind: { const: 'a' } }, { required: ['kind'] }), { $ref: '#/$defs/b' }] })
    const sent = adapt(schema, dialect)
    expect(sent).toMatchObject({ type: 'object', required: ['kind'] })
    expect(Object.keys(sent.properties as Schema)).toEqual(['kind', 'b'])
    expect(sent).not.toHaveProperty('oneOf')
    expect(sent).not.toHaveProperty('anyOf')
    expect(adapt({}, dialect)).toEqual({ type: 'object', properties: {} })
  })
})

test.each(['kimi', 'gemini'] as const)('%s gets references written out, and a cycle ends', (dialect) => {
  const sent = property(dialect, { $ref: '#/$defs/tree', description: 'A' }, { $defs: { tree } })
  expect(sent).toEqual({ ...object({ value: string, next: dialect === 'gemini' ? {} : anything }), description: 'A' })
  expect(property(dialect, { $ref: 'https://example.com/schema.json' })).toEqual(dialect === 'gemini' ? {} : anything)
})

test('references that double at each level do not grow without end', () => {
  const $defs = Object.fromEntries(Array.from({ length: 40 }, (_, level) => [`d${level}`, object({ a: { $ref: `#/$defs/d${level + 1}` }, b: { $ref: `#/$defs/d${level + 1}` } })]))
  expect(JSON.stringify(adapt(object({ x: { $ref: '#/$defs/d0' } }, { $defs }), 'kimi')).length).toBeLessThan(2_000_000)
})

test('OpenAI: dropping the pattern of a name does not forbid the name', () => {
  expect(property('openai', object({}, { patternProperties: { '^(?!x)': string, '^y': string }, additionalProperties: false }))).toEqual(object({}, { patternProperties: { '^y': string } }))
})

test('local: repairs shapeless objects, patternProperties, and does not narrow pattern-only schemas', () => {
  expect(property('local', { not: { oneOf: [{ const: 'a' }] } })).toEqual(anything)
  expect(property('local', { pattern: '^foo' })).toEqual({ description: '{pattern: "^foo"}', ...anything })
  expect(property('local', object({}, { patternProperties: { '^(?!x)': string, '^y': string }, additionalProperties: false }))).toEqual(object({}))
})

test('sibling $ref does not poison subsequent branches, malformed % ref does not throw, and integer enums reject floats', () => {
  const schema = freeze(object({
    x: {
      oneOf: [
        { allOf: [{ $ref: '#/$defs/Common' }, { properties: { a: string }, required: ['a'] }] },
        { allOf: [{ $ref: '#/$defs/Common' }, { properties: { b: string }, required: ['b'] }] },
      ],
    },
  }, { $defs: { Common: { type: 'object', properties: { id: string }, required: ['id'] } } }))
  expect(adapt(schema, 'kimi')).toMatchObject({
    properties: {
      x: {
        anyOf: [
          { type: 'object', required: ['id', 'a'], properties: { id: string, a: string } },
          { type: 'object', required: ['id', 'b'], properties: { id: string, b: string } },
        ],
      },
    },
  })
  expect(property('kimi', { $ref: '#/$defs/100%' })).toEqual(anything)
  expect(property('kimi', { type: 'integer', enum: [1, 1.5] })).toEqual({ type: 'integer', enum: [1] })
  expect(property('gemini', { type: 'string', nullable: true, enum: ['a', 'b'] })).toEqual({ type: 'string', nullable: true, enum: ['a', 'b'] })
})

test.each(['openai', 'local'] as const)('%s: a schema that needs no change stays the same object', (dialect) => {
  const schema = freeze(object({ a: { type: 'string', enum: ['x'] }, b: { type: 'array', items: { $ref: '#/$defs/c' } } }, { $defs: { c: object({ d: { type: 'integer', minimum: 1 } }, { additionalProperties: false }) }, required: ['a'] }))
  expect(adapt(schema, dialect)).toBe(schema)
})

test('conditions of two alternatives are not mixed into a rule that neither has', () => {
  const when = (name: string): Schema => ({ properties: { [name]: { const: '1' } }, required: [name] })
  const first = { if: when('a'), then: { required: ['x'] } }
  const sent = adapt(freeze(object({ a: string, b: string, x: string, y: string }, { allOf: [first, { if: when('b'), then: {}, else: { required: ['y'] } }] })), 'openai')
  // With the second one's `else`, `{ b: '1' }` would need `y`.
  expect(sent).toMatchObject(first)
  expect(sent).not.toHaveProperty('else')
  const list = adapt(freeze(object({}, { allOf: [{ contains: { const: 1 } }, { contains: { const: 2 }, minContains: 3 }] })), 'openai')
  expect(list).not.toHaveProperty('minContains')
})

test.each(['openai', 'local'] as const)('%s: a reference into a rewritten alternative still names what it named', (dialect) => {
  const nested = adapt(freeze(object({ a: { oneOf: [string, { type: 'integer' }] }, b: { $ref: '#/properties/a/oneOf/0' }, c: { $ref: '#/properties/a/oneOf/0' } })), dialect)
  expect(nested).toMatchObject({ properties: { b: { $ref: '#/$defs/moved1' }, c: { $ref: '#/$defs/moved1' } }, $defs: { moved1: string } })
  // The alternative is merged away at the root, and refers to itself.
  const node = object({ value: string, next: { $ref: '#/anyOf/0' } })
  const root = adapt(freeze({ type: 'object', $defs: { moved1: { type: 'null' } }, anyOf: [node] }), dialect)
  expect(root).toMatchObject({ properties: { next: { $ref: '#/$defs/moved2' } }, $defs: { moved1: { type: 'null' }, moved2: { properties: { value: string, next: { $ref: '#/$defs/moved2' } } } } })
})

test('OpenAI: "not" is dropped when a property that it refers to accepts more than before', () => {
  const not = (a: Schema): unknown => (adapt(freeze(object({ a, b: { type: 'string', not: { $ref: '#/properties/a' } } })), 'openai').properties as Record<string, Schema>).b
  expect(not({ type: 'string', pattern: '^(?!x).*$' })).toEqual(string)
  expect(not({ type: 'string', pattern: '^x' })).toEqual({ type: 'string', not: { $ref: '#/properties/a' } })
})

/** Send one message to `model` of a server that this test runs, and return the schema that arrived for the fixture's tool. */
async function sent(model: string, parameters: Schema, { env = freshEnv(), config }: { env?: ReturnType<typeof freshEnv>; config?: object } = {}): Promise<{ supported: boolean; schema: unknown }> {
  let schema: unknown
  using server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const { tools } = await request.json() as { tools?: { function: { name: string; parameters: unknown } }[] }
      schema ??= tools?.find(tool => tool.function.name === 'raw_schema')?.function.parameters
      const chunk = (delta: object, finish: string | null) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
      return new Response(`${chunk({ role: 'assistant', content: 'Hi' }, null)}${chunk({}, 'stop')}data: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } })
    },
  })
  const files = temp()
  const [seen, output, patch] = [join(files, 'seen'), join(files, 'out.json'), join(files, 'patch.yml')]
  for (const fixture of ['provider-directory', 'raw-schema-tool']) {
    const plugin = join(env.BUNDSH_HOME as string, 'profiles/bundsh/node_modules/@fixture', fixture)
    mkdirSync(plugin, { recursive: true })
    copyFileSync(join(import.meta.dir, `fixtures/${fixture}.js`), join(plugin, 'index.js'))
    writeFileSync(join(plugin, 'package.json'), JSON.stringify({ name: `@fixture/${fixture}`, version: '0.0.0', type: 'module', main: './index.js' }))
  }
  const profile = { apiKeyEnv: 'FIXTURE_API_KEY', api: 'openai-completions', baseURL: `http://127.0.0.1:${server.port}/v1`, displayName: 'Fixture', models: [{ id: model, contextWindow: 100_000 }] }
  writeFileSync(patch, JSON.stringify([
    { id: 'llm-pi-ai', config: { providers: { fixture: profile } } },
    ...config ? [{ id: 'bundsh-schema-compat', config }] : [],
    { insert: [
      { id: 'raw-schema-tool', name: '@fixture/raw-schema-tool', config: { parameters, output: seen } },
      { id: 'provider-directory', name: '@fixture/provider-directory', config: { ask: { provider: 'fixture', model, cwd: temp() }, output } },
    ] },
  ]))
  const app = launch({ env: { ...env, FIXTURE_API_KEY: 'none' }, args: ['--patch', patch] })
  try {
    await app.until('provider directory written')
  } finally {
    await app.stop()
  }
  expect(app.stderr()).not.toMatch(/^bundsh-/mu)
  expect(schema).toBeDefined()
  return { supported: existsSync(seen), schema }
}

describe('in the real engine', () => {
  // Kimi refuses each of these, and a local server the first.
  const hostile = object({ any: true, kind: { oneOf: [{ const: 'a' }, { const: 'b' }] }, name: { type: ['string', 'null'], maxLength: 9 } }, { required: ['kind'] })

  test.concurrent('Kimi gets a schema that it accepts', async () => {
    const { supported, schema } = await sent('kimi-k3', hostile)
    if (!supported) {
      // Without the event the plugin must do nothing, which the clean start above shows.
      console.warn('schema-compat: this engine has no llm-pi-ai/tool-parameters event; only the clean start was tested')
      expect(schema).toEqual(hostile)
      return
    }
    expect(schema).toEqual(object({
      any: anything,
      kind: { type: 'string', enum: ['a', 'b'] },
      name: { anyOf: [string, { type: 'null' }], description: '{maxLength: 9}' },
    }, { required: ['kind'] }))
  }, 60_000)

  test.concurrent('a local server gets a schema that it accepts', async () => {
    const { supported, schema } = await sent('some-model', hostile)
    if (supported) expect(schema).toMatchObject({ properties: { any: anything } })
  }, 60_000)

  test.concurrent('the setting turns the rules off for one provider', async () => {
    expect((await sent('kimi-k3', hostile, { config: { dialects: { fixture: 'none' } } })).schema).toEqual(hostile)
  }, 60_000)

  test.concurrent('nothing changes while the plugin is off', async () => {
    const env = freshEnv()
    await bundsh(env, 'plugin', 'disable', 'schema-compat')
    expect((await sent('kimi-k3', hostile, { env })).schema).toEqual(hostile)
  }, 60_000)

  test('repair drops inverted keywords referencing widened definitions and drops unevaluatedProperties on patternProperties loss', () => {
    const adapted = adapt({
      type: 'object',
      $defs: { forbidden: { type: 'string', pattern: '^(?!x).*$' } },
      properties: {
        x: { type: 'string', not: { $ref: '#/$defs/forbidden' } },
      },
      patternProperties: { '^(?!a).*$': { type: 'string' } },
      unevaluatedProperties: false,
    }, 'openai')
    expect((adapted.properties as Record<string, Schema>).x).not.toHaveProperty('not')
    expect(adapted).not.toHaveProperty('unevaluatedProperties')
  })
})
