/**
 * A language server that knows nothing. The first requests get empty answers, as from a server that is still loading.
 * Then every hover tells what the server was started with, and whether it could write to the paths in argv.
 */
import { appendFileSync } from 'node:fs'

const [empty, ...paths] = process.argv.slice(2)
let left = Number(empty)
let buffer = Buffer.alloc(0)

const writes = paths.map((path) => {
  try {
    appendFileSync(path, 'x')
    return 'written'
  } catch (error) {
    return error.code
  }
})

function answer({ method }) {
  if (method === 'initialize') return { capabilities: { textDocumentSync: 1, hoverProvider: true, definitionProvider: true } }
  if (method === 'textDocument/hover') {
    return {
      contents: JSON.stringify({
        writes,
        path: process.env.PATH,
        secret: process.env.PROBE_API_KEY ?? null,
        xdgCache: process.env.XDG_CACHE_HOME ?? null,
        xdgData: process.env.XDG_DATA_HOME ?? null,
        xdgState: process.env.XDG_STATE_HOME ?? null,
      }),
    }
  }
  if (method === 'textDocument/definition') {
    return left-- > 0 ? [] : [{ uri: 'file:///found', range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } } }]
  }
  return null
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk])
  for (let start; (start = buffer.indexOf('\r\n\r\n')) >= 0;) {
    const end = start + 4 + Number(/content-length: (\d+)/iu.exec(buffer.subarray(0, start).toString())[1])
    if (buffer.length < end) return
    const message = JSON.parse(buffer.subarray(start + 4, end).toString())
    buffer = buffer.subarray(end)
    if (message.method === 'exit') process.exit(0)
    if (message.id === undefined) continue
    const body = JSON.stringify({ jsonrpc: '2.0', id: message.id, result: answer(message) })
    process.stdout.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
  }
})
