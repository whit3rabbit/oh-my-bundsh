/**
 * A language server that needs time to load, each time it starts: until it was asked for references three times, it finds
 * none, and renames only in the file it was asked about. A hover ends it after the answer. A rename to `crash` ends it
 * before the answer, once.
 */
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const crashed = join(process.env.XDG_STATE_HOME, 'crashed')
let asked = 0
let buffer = Buffer.alloc(0)

function answer({ method, params }) {
  if (method === 'initialize') return { capabilities: { textDocumentSync: 1, hoverProvider: true, referencesProvider: true, renameProvider: true } }
  if (method === 'textDocument/hover') {
    setTimeout(() => process.exit(1), 50)
    return { contents: 'bye' }
  }
  const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 3 } }
  const asks = params?.textDocument?.uri
  const all = [asks, new URL('b.load', asks ?? 'file:///').href]
  if (method === 'textDocument/references') return ++asked < 3 ? [] : all.map(uri => ({ uri, range }))
  if (method === 'textDocument/rename') {
    if (params.newName === 'crash' && !existsSync(crashed)) {
      writeFileSync(crashed, '')
      process.exit(1)
    }
    const edits = [{ range, newText: params.newName }]
    return { changes: Object.fromEntries((asked < 3 ? [asks] : all).map(uri => [uri, edits])) }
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
