/**
 * A debug adapter that debugs nothing. The "program" is a JSON file that says what to do:
 * `write` is a file it tries to create, `beat` one that a process of its own group keeps changing.
 * It prints what it was given. The expressions "hang" and "die" do what they say.
 */
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

let seq = 0
let buffer = Buffer.alloc(0)
let line = 1
const send = (message) => {
  const text = JSON.stringify({ seq: ++seq, ...message })
  process.stdout.write(`Content-Length: ${Buffer.byteLength(text)}\r\n\r\n${text}`)
}
const event = (name, body) => send({ type: 'event', event: name, body })
const print = output => event('output', { category: 'stdout', output: `${output}\n` })
const stop = reason => event('stopped', { reason, threadId: 1 })

const answers = {
  initialize: () => ({ supportsConfigurationDoneRequest: true, exceptionBreakpointFilters: [{ filter: 'raised' }, { filter: 'uncaught' }] }),
  launch({ program }) {
    const { write, beat } = JSON.parse(readFileSync(program, 'utf8'))
    print(`cwd ${process.cwd()}`)
    print(`path ${process.env.PATH}`)
    print(`secret ${process.env.PROBE_API_KEY}`)
    if (write) {
      try {
        writeFileSync(write, '')
        print('wrote')
      } catch (error) {
        print(error.code)
      }
    }
    // Like lldb-dap, which puts the program into a process group that the engine does not know.
    if (beat) spawn('/bin/sh', ['-c', `while :; do echo x >> '${beat}'; sleep 0.02; done`], { detached: true, stdio: 'ignore' }).unref()
    send({ type: 'request', command: 'runInTerminal', arguments: { args: ['touch', `${program}.terminal`] } })
    event('initialized')
  },
  setBreakpoints: ({ breakpoints }) => ({ breakpoints: breakpoints.map(({ line, condition }) => line === 99 ? { verified: false, message: 'No such line' } : { verified: true, line: condition ? line + 1 : line }) }),
  setExceptionBreakpoints: ({ filters }) => { print(`filters ${filters}`) },
  configurationDone: () => { setTimeout(stop, 10, 'entry') },
  next: () => { line++; setTimeout(stop, 10, 'step') },
  continue: () => { setTimeout(() => { event('exited', { exitCode: 3 }); event('terminated') }, 10) },
  threads: () => ({ threads: [{ id: 1, name: 'main' }] }),
  stackTrace: () => ({ stackFrames: [{ id: 7, name: 'work', line, source: { path: '/src/a.x' } }] }),
  scopes: () => ({ scopes: [{ name: 'Locals', variablesReference: 1 }, { name: 'Globals', variablesReference: 2 }] }),
  variables: ({ variablesReference }) => ({ variables: variablesReference === 1
    ? [{ name: 'text', value: 'a\n  b', type: 'string', variablesReference: 0 }, { name: 'long', value: 'x'.repeat(5000), variablesReference: 5 }]
    : [{ name: `from ${variablesReference}`, value: '1', variablesReference: 0 }] }),
  evaluate({ expression }) {
    if (expression === 'die') process.exit(1)
    return expression === 'hang' ? undefined : { result: `<${expression}>`, variablesReference: 0 }
  },
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk])
  for (let end; (end = buffer.indexOf('\r\n\r\n')) >= 0;) {
    const length = Number(/\d+/u.exec(buffer.toString('latin1', 0, end))[0])
    if (buffer.length < end + 4 + length) return
    const message = JSON.parse(buffer.toString('utf8', end + 4, end + 4 + length))
    buffer = buffer.subarray(end + 4 + length)
    if (message.type === 'response') {
      print(`${message.command} ${message.success}`)
      continue
    }
    // As a real one can, it ignores the request to end the program.
    if (message.command === 'disconnect') continue
    const body = answers[message.command](message.arguments)
    if (message.arguments.expression !== 'hang') send({ type: 'response', request_seq: message.seq, command: message.command, success: true, body })
  }
})
