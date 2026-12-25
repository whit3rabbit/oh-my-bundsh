/**
 * Test plugin: gives every agent the tool `raw_schema`, whose parameters are `config.parameters` as they are, like a
 * tool from an MCP server. It writes to `config.output` whether the engine lets plugins adapt tool schemas.
 */
import { writeFileSync } from 'node:fs'

export const name = 'raw-schema-tool'
export const inject = ['tools']

export function apply(ctx, { parameters, output }) {
  ctx.tools.register({
    name: 'raw_schema',
    description: 'Does nothing.',
    parameters,
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute: async () => '',
  })
  ctx.on('llm-pi-ai/tool-parameters', (_request, _parameters, next) => {
    writeFileSync(output, 'yes')
    return next()
  })
}
