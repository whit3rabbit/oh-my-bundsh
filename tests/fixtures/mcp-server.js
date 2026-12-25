/** Test MCP server over stdio. Its one tool returns where and how the server runs. */
import { createInterface } from 'node:readline'

const send = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined) continue
  if (method === 'initialize') send({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } } })
  else if (method === 'tools/list') send({ id, result: { tools: [{ name: 'where', description: 'Where it runs', inputSchema: { type: 'object', properties: {} } }] } })
  else if (method === 'tools/call') send({ id, result: { content: [{ type: 'text', text: JSON.stringify({ cwd: process.cwd(), root: process.env.CLAUDE_PLUGIN_ROOT, secret: process.env.SECRET, port: process.env.PORT, path: process.env.PATH }) }] } })
  else send({ id, error: { code: -32601, message: 'Unknown method' } })
}
